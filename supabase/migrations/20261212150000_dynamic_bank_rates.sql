-- ============================================================
-- Dynamic bank rates: the advertised deposit and credit rate tables
-- (bank_product_terms) can follow the bank's liquidity.
--
-- The rule (bank_rate_policy holds every number, nothing is a constant
-- in code):
--
--   liquidity %  = (deposits + bond funding - loans) / (deposits + bond
--                  funding), from the latest nightly bank snapshot;
--   scarcity     = 0 at full_liquidity_pct or above, 1 at
--                  empty_liquidity_pct or below, a straight line between;
--   rate(term)   = min + term premium + shift,
--   shift        = scarcity x (max - min - largest premium), rounded to
--                  step_pct.
--
-- So plenty of liquidity gives the lowest rates (the bank wants to lend
-- and does not need deposits), little liquidity gives the highest ones
-- (loans cost more, deposits earn more), the whole term ladder moves
-- together, and no rate ever leaves [min, max].
--
-- Off by default: until an admin turns it on, both tables stay hand-set
-- exactly as before. Like every change to the tables, a repricing only
-- changes what is OFFERED (the calculators, and the "from X%" line of a
-- credit offer's banner): an open deposit or loan keeps its own rate,
-- which lives in its row of the bank Sheet, and no booked interest moves.
--
-- Pricing runs inside record_bank_daily_snapshot (pg_cron, three firings
-- a Baku day) and when an admin saves the policy. Every repricing and
-- every policy change leaves a settings_changes row.
--
-- All arithmetic is in whole hundredths of a percent (and whole qepik),
-- so lib/bankRates.ts - the settings page's preview - gives the same
-- figures to the last digit. Keep the two in step.
-- ============================================================

-- ------------------------------------------------------------
-- 1. The policy: one row.
-- ------------------------------------------------------------
create table if not exists public.bank_rate_policy (
  id                   boolean primary key default true,
  -- false: the tables are hand-set (admin_set_bank_product_terms).
  auto                 boolean not null default false,
  -- Liquidity at or above this: the lowest rates.
  full_liquidity_pct   numeric(5,2) not null default 60,
  -- Liquidity at or below this: the highest rates.
  empty_liquidity_pct  numeric(5,2) not null default 0,
  -- Rates move in steps of this many percentage points.
  step_pct             numeric(4,2) not null default 0.5,
  credit_min_pct       numeric(5,2) not null default 9,
  credit_max_pct       numeric(5,2) not null default 18,
  deposit_min_pct      numeric(5,2) not null default 11,
  deposit_max_pct      numeric(5,2) not null default 16,
  -- [{"term_months": 3, "premium_pct": 1}, ...]: the terms on offer and
  -- how far each sits above the product's base rate.
  credit_ladder        jsonb not null,
  deposit_ladder       jsonb not null,
  -- What the last pricing run used (the watchdog reads priced_at).
  priced_at            timestamptz,
  priced_snapshot_date date,
  priced_liquidity_pct numeric(5,2),
  updated_at           timestamptz not null default now(),
  constraint bank_rate_policy_single_row check (id),
  constraint bank_rate_policy_liquidity_range check (
    empty_liquidity_pct >= 0 and full_liquidity_pct <= 100
    and empty_liquidity_pct < full_liquidity_pct),
  constraint bank_rate_policy_step check (step_pct in (0.25, 0.5, 1)),
  constraint bank_rate_policy_credit_bounds check (
    credit_min_pct >= 0 and credit_max_pct <= 100
    and credit_min_pct <= credit_max_pct),
  constraint bank_rate_policy_deposit_bounds check (
    deposit_min_pct >= 0 and deposit_max_pct <= 100
    and deposit_min_pct <= deposit_max_pct),
  constraint bank_rate_policy_ladders check (
    jsonb_typeof(credit_ladder) = 'array'
    and jsonb_typeof(deposit_ladder) = 'array')
);

comment on table public.bank_rate_policy is
  'How the advertised bank rates follow liquidity (one row). Written only by set_bank_rate_policy and reprice_bank_rates; read by admins.';

alter table public.bank_rate_policy enable row level security;

drop policy if exists "bank_rate_policy admin read" on public.bank_rate_policy;
create policy "bank_rate_policy admin read" on public.bank_rate_policy
  for select to authenticated
  using ((select public.is_fund_admin()));

-- No write policy and no write grant: the definer functions below are
-- the only writers.
revoke all on table public.bank_rate_policy from public, anon, authenticated;
grant select on table public.bank_rate_policy to authenticated;

-- The starting row: automatic mode off, the bounds above, and each
-- product's ladder read off the table as it stands today (a term's
-- premium = its rate minus the product's lowest rate).
insert into public.bank_rate_policy (id, credit_ladder, deposit_ladder)
select true,
       coalesce((
         select jsonb_agg(jsonb_build_object(
                  'term_months', t.term_months,
                  'premium_pct', trim_scale(round(t.annual_rate_pct - m.lo, 2)))
                  order by t.term_months)
         from public.bank_product_terms t
         cross join (select min(annual_rate_pct) as lo
                     from public.bank_product_terms where product = 'credit') m
         where t.product = 'credit'),
         '[{"term_months": 12, "premium_pct": 0}]'::jsonb),
       coalesce((
         select jsonb_agg(jsonb_build_object(
                  'term_months', t.term_months,
                  'premium_pct', trim_scale(round(t.annual_rate_pct - m.lo, 2)))
                  order by t.term_months)
         from public.bank_product_terms t
         cross join (select min(annual_rate_pct) as lo
                     from public.bank_product_terms where product = 'deposit') m
         where t.product = 'deposit'),
         '[{"term_months": 12, "premium_pct": 0}]'::jsonb)
on conflict (id) do nothing;

-- ------------------------------------------------------------
-- 2. The arithmetic (pure; mirrored by lib/bankRates.ts).
-- ------------------------------------------------------------

-- Liquidity as a percentage with two decimals, half up, never outside
-- 0..100. Nothing to lend from (no funding, or more lent than funded)
-- reads as 0.
create or replace function public.bank_liquidity_pct(
  p_deposits_azn numeric, p_bond_funding_azn numeric, p_loans_azn numeric)
returns numeric
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  -- whole qepik
  v_funding bigint := round((coalesce(p_deposits_azn, 0) + coalesce(p_bond_funding_azn, 0)) * 100)::bigint;
  v_loans   bigint := round(coalesce(p_loans_azn, 0) * 100)::bigint;
  v_free    bigint;
begin
  if v_funding <= 0 then
    return 0;
  end if;
  v_free := greatest(0, least(v_funding, v_funding - v_loans));
  -- hundredths of a percent, rounded half up in whole numbers
  return round(((2 * 10000 * v_free + v_funding) / (2 * v_funding))::numeric / 100, 2);
end;
$$;

-- One product's table at a given liquidity:
-- [{"term_months": .., "annual_rate_pct": ..}], shortest term first.
create or replace function public.bank_rates_compute(
  p_liquidity_pct numeric,
  p_min_pct numeric, p_max_pct numeric,
  p_full_pct numeric, p_empty_pct numeric,
  p_step_pct numeric, p_ladder jsonb)
returns jsonb
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  -- whole hundredths of a percent
  v_liq   bigint := greatest(0, least(10000, round(coalesce(p_liquidity_pct, 0) * 100)))::bigint;
  v_min   bigint := round(p_min_pct * 100)::bigint;
  v_max   bigint := round(p_max_pct * 100)::bigint;
  v_full  bigint := round(p_full_pct * 100)::bigint;
  v_empty bigint := round(p_empty_pct * 100)::bigint;
  v_step  bigint := round(p_step_pct * 100)::bigint;
  v_den   bigint;
  v_num   bigint;
  v_top   bigint;  -- the largest term premium
  v_range bigint;  -- how far the whole ladder can move
  v_shift bigint;
begin
  v_den := v_full - v_empty;
  if v_den is null or v_den <= 0 or v_step is null or v_step <= 0
     or v_min is null or v_max is null or v_max < v_min
     or p_ladder is null or jsonb_typeof(p_ladder) <> 'array'
     or jsonb_array_length(p_ladder) = 0 then
    raise exception 'invalid rate policy';
  end if;

  select coalesce(max(round((e->>'premium_pct')::numeric * 100)), 0)::bigint
    into v_top
    from jsonb_array_elements(p_ladder) e;
  v_range := v_max - v_min - v_top;
  if v_range < 0 then
    raise exception 'term premiums do not fit between the bounds';
  end if;

  -- scarcity = v_num / v_den, between 0 and 1
  v_num := greatest(0, least(v_den, v_full - v_liq));
  if v_num = v_den then
    v_shift := v_range;
  else
    -- v_range * scarcity, rounded half up to a whole step
    v_shift := least(v_range,
      ((2 * v_range * v_num + v_den * v_step) / (2 * v_den * v_step)) * v_step);
  end if;

  return (
    select jsonb_agg(jsonb_build_object(
             'term_months', (e->>'term_months')::int,
             'annual_rate_pct', trim_scale(
               (v_min + round((e->>'premium_pct')::numeric * 100)::bigint + v_shift)::numeric / 100))
             order by (e->>'term_months')::int)
    from jsonb_array_elements(p_ladder) e);
end;
$$;

-- The stored policy's settings as one JSON value (for the change record
-- and the answer to the page) - without the pricing bookkeeping. Null
-- while there is no row.
create or replace function public.bank_rate_policy_settings()
returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'auto', p.auto,
    'full_liquidity_pct', trim_scale(p.full_liquidity_pct),
    'empty_liquidity_pct', trim_scale(p.empty_liquidity_pct),
    'step_pct', trim_scale(p.step_pct),
    'credit_min_pct', trim_scale(p.credit_min_pct),
    'credit_max_pct', trim_scale(p.credit_max_pct),
    'deposit_min_pct', trim_scale(p.deposit_min_pct),
    'deposit_max_pct', trim_scale(p.deposit_max_pct),
    'credit_ladder', p.credit_ladder,
    'deposit_ladder', p.deposit_ladder)
  from public.bank_rate_policy p
  where p.id
$$;

revoke execute on function public.bank_liquidity_pct(numeric, numeric, numeric) from public, anon, authenticated;
revoke execute on function public.bank_rates_compute(numeric, numeric, numeric, numeric, numeric, numeric, jsonb) from public, anon, authenticated;
revoke execute on function public.bank_rate_policy_settings() from public, anon, authenticated;

-- ------------------------------------------------------------
-- 3. Pricing: write both tables from the latest snapshot.
-- ------------------------------------------------------------
-- Internal (no client may execute it). A no-op while automatic mode is
-- off or before the first snapshot. A table that comes out the same is
-- left alone and leaves no record; one that moves is replaced and
-- recorded with the liquidity that moved it. p_actor: the admin whose
-- save caused the run, null for the nightly one.
create or replace function public.reprice_bank_rates(p_actor uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pol     public.bank_rate_policy%rowtype;
  v_snap    record;
  v_liq     numeric;
  v_prod    text;
  v_old     jsonb;
  v_new     jsonb;
  v_changed text[] := array[]::text[];
begin
  select * into v_pol from public.bank_rate_policy where id for update;
  if not found or not v_pol.auto then
    return jsonb_build_object('auto', false);
  end if;

  select s.snapshot_date, s.deposits_azn, s.bond_funding_azn, s.loans_azn
    into v_snap
    from public.bank_daily_snapshots s
   order by s.snapshot_date desc
   limit 1;
  if not found then
    return jsonb_build_object('auto', true, 'priced', false, 'reason', 'no_snapshot');
  end if;

  v_liq := public.bank_liquidity_pct(
    v_snap.deposits_azn, v_snap.bond_funding_azn, v_snap.loans_azn);

  foreach v_prod in array array['credit', 'deposit'] loop
    v_new := public.bank_rates_compute(
      v_liq,
      case v_prod when 'credit' then v_pol.credit_min_pct else v_pol.deposit_min_pct end,
      case v_prod when 'credit' then v_pol.credit_max_pct else v_pol.deposit_max_pct end,
      v_pol.full_liquidity_pct, v_pol.empty_liquidity_pct, v_pol.step_pct,
      case v_prod when 'credit' then v_pol.credit_ladder else v_pol.deposit_ladder end);

    select jsonb_agg(jsonb_build_object(
             'term_months', t.term_months,
             'annual_rate_pct', trim_scale(t.annual_rate_pct))
             order by t.term_months)
      into v_old
      from public.bank_product_terms t
     where t.product = v_prod;

    if v_new is distinct from v_old then
      delete from public.bank_product_terms where product = v_prod;
      insert into public.bank_product_terms (product, term_months, annual_rate_pct, updated_at)
      select v_prod, x.term_months, x.annual_rate_pct, now()
      from jsonb_to_recordset(v_new) as x(term_months int, annual_rate_pct numeric);

      insert into public.settings_changes (changed_by, setting, old_value, new_value)
      values (
        p_actor, v_prod || '_rates_auto',
        jsonb_build_object('liquidity_pct', v_pol.priced_liquidity_pct, 'rates', v_old),
        jsonb_build_object('liquidity_pct', v_liq,
                           'snapshot_date', v_snap.snapshot_date, 'rates', v_new));
      v_changed := v_changed || v_prod;
    end if;
  end loop;

  update public.bank_rate_policy
     set priced_at = now(),
         priced_snapshot_date = v_snap.snapshot_date,
         priced_liquidity_pct = v_liq
   where id;

  return jsonb_build_object(
    'auto', true, 'priced', true,
    'liquidity_pct', v_liq,
    'snapshot_date', v_snap.snapshot_date,
    'changed', to_jsonb(v_changed));
end;
$$;

revoke all on function public.reprice_bank_rates(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------
-- 4. Saving the policy.
-- ------------------------------------------------------------
-- Internal: validate, store, record the change, then price at once so
-- the tables match the new policy. Messages are Azerbaijani - the
-- settings page shows them as they are.
create or replace function public.set_bank_rate_policy(p_policy jsonb, p_actor uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_next  public.bank_rate_policy%rowtype;
  v_old   jsonb;
  v_new   jsonb;
  v_prod  text;
  v_name  text;
  v_in    jsonb;
  v_lad   jsonb;
  v_rows  int;
  v_terms int;
  v_bad   boolean;
  v_top   numeric;
  v_min   numeric;
  v_max   numeric;
  v_rates jsonb;
begin
  if p_policy is null or jsonb_typeof(p_policy) <> 'object' then
    raise exception 'Yanlış sorğu';
  end if;

  v_next.auto                := coalesce((p_policy->>'auto')::boolean, false);
  v_next.full_liquidity_pct  := round((p_policy->>'full_liquidity_pct')::numeric, 2);
  v_next.empty_liquidity_pct := round((p_policy->>'empty_liquidity_pct')::numeric, 2);
  v_next.step_pct            := round((p_policy->>'step_pct')::numeric, 2);
  v_next.credit_min_pct      := round((p_policy->>'credit_min_pct')::numeric, 2);
  v_next.credit_max_pct      := round((p_policy->>'credit_max_pct')::numeric, 2);
  v_next.deposit_min_pct     := round((p_policy->>'deposit_min_pct')::numeric, 2);
  v_next.deposit_max_pct     := round((p_policy->>'deposit_max_pct')::numeric, 2);

  if v_next.full_liquidity_pct is null or v_next.empty_liquidity_pct is null
     or v_next.step_pct is null
     or v_next.credit_min_pct is null or v_next.credit_max_pct is null
     or v_next.deposit_min_pct is null or v_next.deposit_max_pct is null then
    raise exception 'Bütün xanalar doldurulmalıdır';
  end if;
  if v_next.empty_liquidity_pct < 0 or v_next.full_liquidity_pct > 100
     or v_next.empty_liquidity_pct >= v_next.full_liquidity_pct then
    raise exception 'Likvidlik aralığı yanlışdır: aşağı hədd yuxarı həddən kiçik, hər ikisi 0–100 arasında olmalıdır';
  end if;
  if v_next.step_pct not in (0.25, 0.5, 1) then
    raise exception 'Addım 0,25, 0,5 və ya 1 faiz bəndi ola bilər';
  end if;

  foreach v_prod in array array['credit', 'deposit'] loop
    v_name := case v_prod when 'credit' then 'Kredit' else 'Depozit' end;
    v_min  := case v_prod when 'credit' then v_next.credit_min_pct else v_next.deposit_min_pct end;
    v_max  := case v_prod when 'credit' then v_next.credit_max_pct else v_next.deposit_max_pct end;
    v_in   := p_policy->(v_prod || '_ladder');

    if v_min < 0 or v_max > 100 or v_min > v_max then
      raise exception '%: faiz həddi yanlışdır (0–100 arasında, aşağı hədd yuxarıdan böyük olmamalıdır)', v_name;
    end if;
    if v_in is null or jsonb_typeof(v_in) <> 'array' or jsonb_array_length(v_in) = 0 then
      raise exception '%: ən azı bir müddət olmalıdır', v_name;
    end if;
    if jsonb_array_length(v_in) > 60 then
      raise exception '%: həddindən çox sətir (maksimum 60)', v_name;
    end if;

    select jsonb_agg(jsonb_build_object(
             'term_months', x.term_months,
             'premium_pct', trim_scale(round(x.premium_pct, 2)))
             order by x.term_months),
           count(*), count(distinct x.term_months),
           coalesce(bool_or(x.term_months is null or x.premium_pct is null
                            or x.term_months < 1 or x.term_months > 120
                            or x.premium_pct < 0 or x.premium_pct > 100), true),
           max(round(x.premium_pct, 2))
      into v_lad, v_rows, v_terms, v_bad, v_top
      from jsonb_to_recordset(v_in) as x(term_months int, premium_pct numeric);

    if v_bad then
      raise exception '%: hər sətirdə müddət 1–120 ay, əlavə isə 0–100 arasında olmalıdır', v_name;
    end if;
    if v_terms <> v_rows then
      raise exception '%: eyni müddət iki dəfə daxil edilib', v_name;
    end if;
    if v_top > v_max - v_min then
      raise exception '%: ən böyük müddət əlavəsi (%) hədlər arasındakı fərqdən (%) çoxdur',
        v_name, trim_scale(v_top), trim_scale(v_max - v_min);
    end if;

    if v_prod = 'credit' then
      v_next.credit_ladder := v_lad;
    else
      v_next.deposit_ladder := v_lad;
    end if;
  end loop;

  perform 1 from public.bank_rate_policy where id for update;
  v_old := public.bank_rate_policy_settings();

  insert into public.bank_rate_policy as t (
    id, auto, full_liquidity_pct, empty_liquidity_pct, step_pct,
    credit_min_pct, credit_max_pct, deposit_min_pct, deposit_max_pct,
    credit_ladder, deposit_ladder, updated_at)
  values (
    true, v_next.auto, v_next.full_liquidity_pct, v_next.empty_liquidity_pct, v_next.step_pct,
    v_next.credit_min_pct, v_next.credit_max_pct, v_next.deposit_min_pct, v_next.deposit_max_pct,
    v_next.credit_ladder, v_next.deposit_ladder, now())
  on conflict (id) do update set
    auto = excluded.auto,
    full_liquidity_pct = excluded.full_liquidity_pct,
    empty_liquidity_pct = excluded.empty_liquidity_pct,
    step_pct = excluded.step_pct,
    credit_min_pct = excluded.credit_min_pct,
    credit_max_pct = excluded.credit_max_pct,
    deposit_min_pct = excluded.deposit_min_pct,
    deposit_max_pct = excluded.deposit_max_pct,
    credit_ladder = excluded.credit_ladder,
    deposit_ladder = excluded.deposit_ladder,
    updated_at = now();

  v_new := public.bank_rate_policy_settings();
  if v_new is distinct from v_old then
    insert into public.settings_changes (changed_by, setting, old_value, new_value)
    values (p_actor, 'bank_rate_policy', v_old, v_new);
  end if;

  v_rates := public.reprice_bank_rates(p_actor);

  return jsonb_build_object('ok', true, 'policy', v_new, 'rates', v_rates);
end;
$$;

revoke all on function public.set_bank_rate_policy(jsonb, uuid) from public, anon, authenticated;

-- What the settings page calls.
create or replace function public.admin_set_bank_rate_policy(p_policy jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  return public.set_bank_rate_policy(p_policy, auth.uid());
end;
$$;

revoke all on function public.admin_set_bank_rate_policy(jsonb) from public, anon, authenticated;
grant execute on function public.admin_set_bank_rate_policy(jsonb) to authenticated;

-- ------------------------------------------------------------
-- 5. Hand-set tables: refused while automatic mode is on.
-- ------------------------------------------------------------
-- admin_set_bank_product_terms as it is live (20261212120000_admin_settings),
-- plus the lines marked "bank_rate_policy": in automatic mode the table
-- is the formula's output, so a hand edit would only last until the next
-- pricing run.
create or replace function public.admin_set_bank_product_terms(p_product text, p_terms jsonb)
 returns json
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_count int;
  v_old jsonb;  -- settings_changes
  v_new jsonb;  -- settings_changes
begin
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  -- bank_rate_policy
  if exists (select 1 from public.bank_rate_policy where id and auto) then
    raise exception 'Avtomatik rejim açıqdır: dərəcələri likvidlik təyin edir. Əl ilə dəyişmək üçün əvvəlcə avtomatik rejimi söndürün.';
  end if;
  if p_product not in ('deposit','credit') then
    raise exception 'Yanlış məhsul: %', p_product;
  end if;
  if p_terms is null or jsonb_typeof(p_terms) <> 'array' or jsonb_array_length(p_terms) = 0 then
    raise exception 'Ən azı bir müddət/faiz sətri tələb olunur';
  end if;
  if jsonb_array_length(p_terms) > 60 then
    raise exception 'Həddindən çox sətir (maksimum 60)';
  end if;

  -- settings_changes: the table as it stands before this save.
  select jsonb_agg(jsonb_build_object(
           'term_months', t.term_months, 'annual_rate_pct', t.annual_rate_pct)
           order by t.term_months)
    into v_old
    from public.bank_product_terms t
   where t.product = p_product;

  delete from public.bank_product_terms where product = p_product;

  insert into public.bank_product_terms (product, term_months, annual_rate_pct, updated_at)
  select p_product, x.term_months, x.annual_rate_pct, now()
  from jsonb_to_recordset(p_terms) as x(term_months int, annual_rate_pct numeric)
  where x.term_months is not null and x.annual_rate_pct is not null;

  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'Heç bir keçərli sətir tapılmadı';
  end if;

  -- settings_changes: ...and after it.
  select jsonb_agg(jsonb_build_object(
           'term_months', t.term_months, 'annual_rate_pct', t.annual_rate_pct)
           order by t.term_months)
    into v_new
    from public.bank_product_terms t
   where t.product = p_product;

  if v_new is distinct from v_old then
    insert into public.settings_changes (changed_by, setting, old_value, new_value)
    values (auth.uid(), p_product || '_rates', v_old, v_new);
  end if;

  return json_build_object('ok', true, 'product', p_product, 'count', v_count);
end; $function$;

-- ------------------------------------------------------------
-- 6. The nightly snapshot prices the rates.
-- ------------------------------------------------------------
-- record_bank_daily_snapshot as it is live, plus the lines marked
-- "bank_rate_policy". Every firing prices (a no-op when nothing moved),
-- so a run that failed is retried by the day's later firings; a pricing
-- failure is caught and reported in the answer, and never costs the
-- snapshot itself.
create or replace function public.record_bank_daily_snapshot(
  p_secret text, p_deposits_azn numeric, p_loans_azn numeric,
  p_asset_reserve_azn numeric default 0)
 returns json
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_expected text;
  v_day date;
  v_bond numeric;
  v_interest numeric;
  v_rewards numeric;
  v_inserted boolean;
  v_rates jsonb;  -- bank_rate_policy
begin
  select decrypted_secret into v_expected
  from vault.decrypted_secrets where name = 'minute-cron-bearer';
  if v_expected is null or p_secret is distinct from v_expected then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  if p_deposits_azn is null or p_deposits_azn < 0
     or p_loans_azn is null or p_loans_azn < 0 then
    raise exception 'invalid snapshot values';
  end if;

  v_day := (now() at time zone 'Asia/Baku')::date;
  v_bond := coalesce(public.bond_funding_azn(), 0);
  select coalesce(sum(amount_azn), 0) into v_interest
    from public.bank_interest_accruals where settled_at is null;
  select coalesce(sum(amount_azn), 0) into v_rewards
    from public.daily_reward_claims where settled_at is null;

  insert into public.bank_daily_snapshots (
    snapshot_date, deposits_azn, loans_azn, bond_funding_azn,
    asset_reserve_azn, net_liquidity_azn,
    unsettled_interest_azn, unsettled_rewards_azn
  ) values (
    v_day, p_deposits_azn, p_loans_azn, v_bond,
    greatest(coalesce(p_asset_reserve_azn, 0), 0),
    p_deposits_azn + v_bond - p_loans_azn,
    v_interest, v_rewards
  )
  on conflict (snapshot_date) do nothing;
  v_inserted := found;

  -- bank_rate_policy
  begin
    v_rates := public.reprice_bank_rates(null);
  exception when others then
    v_rates := jsonb_build_object('error', sqlerrm);
  end;

  return json_build_object('recorded', v_inserted, 'snapshot_date', v_day,
                           'rates', v_rates);  -- bank_rate_policy
end;
$function$;

-- ------------------------------------------------------------
-- 7. Watchdog: automatic mode on, but nothing priced for two days.
-- ------------------------------------------------------------
-- Asked by the daily Vercel cron (/api/payment-reminders) with its own
-- secret, like backup_watchdog: a second clock, so rates that stopped
-- following liquidity (the snapshot job went quiet, or pricing keeps
-- failing) are noticed. Writes one bell entry a day for the admin and
-- hands the text back for the caller to push.
create or replace function public.bank_rates_watchdog(p_secret text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_secret text;
  v_auto   boolean;
  v_priced timestamptz;
  v_stale  boolean;
  v_admin  uuid;
  v_ins    uuid;
  v_title  constant text := 'Faiz dərəcələri yenilənmir';
  v_body   text;
begin
  select value into v_secret
    from private.app_secrets
   where name = 'payment_reminder_secret';
  if v_secret is null or p_secret is null or p_secret <> v_secret then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  select auto, priced_at into v_auto, v_priced
    from public.bank_rate_policy where id;
  v_stale := coalesce(v_auto, false)
             and (v_priced is null or v_priced < now() - interval '50 hours');

  if v_stale then
    v_body := format(
      'Avtomatik faiz dərəcələri 2 gündən çoxdur hesablanmır — gündəlik bank qeydi işləmir. Son hesablama: %s. Dərəcələr son vəziyyətində qalıb.',
      coalesce(to_char(v_priced at time zone 'Asia/Baku', 'DD.MM.YYYY HH24:MI'), 'yoxdur'));
    v_admin := public.fund_admin_user_id();
    if v_admin is not null then
      insert into public.notifications (user_id, kind, title, body, dedupe_key)
      values (v_admin, 'announcement', v_title, v_body,
              'bank-rates-stale:' || to_char(now() at time zone 'utc', 'YYYY-MM-DD'))
      on conflict (dedupe_key) do nothing
      returning id into v_ins;
    end if;
  end if;

  return jsonb_build_object(
    'stale', v_stale,
    'priced_at', v_priced,
    'notify', v_ins is not null,
    'title', v_title,
    'body', v_body);
end;
$$;

revoke all on function public.bank_rates_watchdog(text) from public, anon, authenticated;
grant execute on function public.bank_rates_watchdog(text) to anon, authenticated;

-- ------------------------------------------------------------
-- 8. Housekeeping from 20261212120000_admin_settings: the change log's
--    identity sequence kept the default client grants.
-- ------------------------------------------------------------
revoke all on sequence public.settings_changes_id_seq from public, anon, authenticated;
