-- ============================================================
-- Share ownership caps (Tənzimləmələr → Pay limitləri).
--
-- fund_config has held the two caps all along; now İsmayıl edits them:
--
--   float_cap_pct     everyone except the principal (İsmayıl), together
--   external_cap_pct  the external members, together: a slice INSIDE the
--                     first cap, not on top of it
--
-- What is left, 100 % − float_cap_pct, is İsmayıl's own floor.
--
-- 1. The floor becomes strict. Until now float_cap_pct only limited what
--    the FUND sells; a sell order İsmayıl placed from his own account went
--    to other members unchecked. Both now answer to one rule:
--
--      what he owns, less what he has already promised (pending sales and
--      open sell orders), never goes below his floor.
--
--    available_to_sell() applies it to his own orders and
--    fund_sell_capacity() to the fund's, so place_order stays as it is.
--    Two things follow from "already promised":
--      * his open sell orders use up the fund's room too, or the two could
--        both fill and pass the cap together;
--      * shares he is buying back make room once the trade is confirmed,
--        not while it is pending (it may still be rejected).
--
-- 2. admin_share_caps() reads the caps and how much of each is taken;
--    admin_set_share_caps() writes both at once.
--
-- 3. A range guard, and a settings_changes row for every change, however
--    it is made.
--
-- Lowering a cap takes nobody's shares: whoever is above it keeps them, and
-- İsmayıl and the fund sell no more until there is room again. Only a sale
-- of his that is already under way and would not fit has to be settled
-- first.
-- ============================================================

-- ------------------------------------------------------------
-- 1. The floor.
-- ------------------------------------------------------------

-- LIVE definition + the last term. Below zero when İsmayıl is already
-- under the floor (the cap was lowered to less than the others hold).
create or replace function public.available_to_sell(p_holder text)
returns numeric
language sql stable security definer set search_path = public, pg_temp as $$
  select
    public.effective_units(p_holder)
    - coalesce((select sum(o.remaining_units) from public.orders o
                where o.side='sell' and o.status in ('open','partial') and o.hidden = false
                  and public.norm(o.holder_name) = public.norm(p_holder)), 0)
    - coalesce((select sum(t.units) from public.trades t
                where t.status='pending' and public.norm(t.seller_name) = public.norm(p_holder)), 0)
    -- The floor İsmayıl keeps; nobody else has one.
    - coalesce((select c.total_units * (1 - c.float_cap_pct) from public.fund_config c
                where c.id = 1 and public.norm(c.principal_name) = public.norm(p_holder)), 0)
$$;

-- The fund sells İsmayıl's shares, so it can sell what he could.
create or replace function public.fund_sell_capacity()
returns numeric
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_total numeric; v_principal text;
begin
  select total_units, principal_name into v_total, v_principal from public.fund_config where id=1;
  if v_total is null or v_total <= 0 then return 0; end if;
  return greatest(0, public.available_to_sell(v_principal));
end; $$;

-- ------------------------------------------------------------
-- 2. Reading and writing the caps.
-- ------------------------------------------------------------

create or replace function public.admin_share_caps()
returns json
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  return (
    select json_build_object(
      'total_units',      c.total_units,
      'float_cap_pct',    c.float_cap_pct,
      'external_cap_pct', c.external_cap_pct,
      -- Cap less room = taken: what the others hold, plus what İsmayıl has
      -- promised them (pending sales, open sell orders).
      'others_units',     c.total_units * c.float_cap_pct
                            - public.available_to_sell(c.principal_name),
      -- Held, pending and open buy orders: what place_order counts.
      'external_units',   public.external_committed_units()
    )
    from public.fund_config c where c.id = 1
  );
end;
$$;

revoke all on function public.admin_share_caps() from public, anon;
grant execute on function public.admin_share_caps() to authenticated;

create or replace function public.admin_set_share_caps(
  p_float_cap_pct numeric, p_external_cap_pct numeric)
returns json
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_principal text;
  v_promised  numeric;
begin
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  -- "is not true" also catches null; NaN sorts above every number.
  if (p_float_cap_pct between 0 and 1
      and p_external_cap_pct between 0 and 1) is not true then
    raise exception 'Limitlər 0–100%% aralığında olmalıdır.';
  end if;
  if p_external_cap_pct > p_float_cap_pct then
    raise exception 'Kənar üzvlərin limiti ümumi limitdən çox ola bilməz.';
  end if;

  update public.fund_config
     set float_cap_pct    = round(p_float_cap_pct, 4),
         external_cap_pct = round(p_external_cap_pct, 4),
         updated_at       = now()
   where id = 1
  returning principal_name into v_principal;

  -- Shares İsmayıl has promised under the old cap (his open sell orders,
  -- his and the fund's sales awaiting confirmation) can still leave him.
  -- If they no longer fit, the new floor would not hold: refuse it (this
  -- undoes the update) until he has cancelled or settled them.
  v_promised :=
    coalesce((select sum(o.remaining_units) from public.orders o
              where o.side = 'sell' and o.status in ('open','partial') and o.hidden = false
                and public.norm(o.holder_name) = public.norm(v_principal)), 0)
    + coalesce((select sum(t.units) from public.trades t
                where t.status = 'pending' and public.norm(t.seller_name) = public.norm(v_principal)), 0);
  if v_promised > 0 and public.available_to_sell(v_principal) < 0 then
    raise exception '%', format(
      'Bu limitə sığmayan satışınız var: %s pay açıq sifarişdədir və ya təsdiq gözləyir. Əvvəlcə Bazar səhifəsində ləğv edin və ya təsdiqləyin.',
      replace(trim_scale(v_promised)::text, '.', ','));
  end if;

  return public.admin_share_caps();
end;
$$;

revoke all on function public.admin_set_share_caps(numeric, numeric) from public, anon;
grant execute on function public.admin_set_share_caps(numeric, numeric) to authenticated;

-- ------------------------------------------------------------
-- 3. The guard and the record.
-- ------------------------------------------------------------
alter table public.fund_config
  drop constraint if exists fund_config_share_caps_range;
alter table public.fund_config
  add constraint fund_config_share_caps_range
  check (external_cap_pct >= 0
         and external_cap_pct <= float_cap_pct
         and float_cap_pct <= 1);

create or replace function public.tg_fund_config_log_share_caps()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.settings_changes (changed_by, setting, old_value, new_value)
  values (auth.uid(), 'share_caps',
    jsonb_build_object('float_cap_pct', old.float_cap_pct,
                       'external_cap_pct', old.external_cap_pct),
    jsonb_build_object('float_cap_pct', new.float_cap_pct,
                       'external_cap_pct', new.external_cap_pct));
  return null;
end;
$$;

revoke all on function public.tg_fund_config_log_share_caps()
  from public, anon, authenticated;

drop trigger if exists fund_config_log_share_caps on public.fund_config;
create trigger fund_config_log_share_caps
  after update of float_cap_pct, external_cap_pct on public.fund_config
  for each row
  when (old.float_cap_pct is distinct from new.float_cap_pct
        or old.external_cap_pct is distinct from new.external_cap_pct)
  execute function public.tg_fund_config_log_share_caps();

comment on table public.settings_changes is
  'Audit trail of the money settings (commission, ownership caps, bank rate tables and the rule that prices them). Written only by the database: triggers on fund_config and the bank rate functions.';
