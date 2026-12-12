-- ============================================================
-- Admin settings (Tənzimləmələr, /settings) — the database side.
--
-- 1. A range guard on the fund's commission, now that İsmayıl can edit it
--    from the settings page (sync_fund_state writes it; the page's route
--    validates too — this is the backstop).
--
-- 2. Bond payment reminders for the bank's admin: every scheduled
--    istiqraz coupon / nominal payment the bank owes and has not yet
--    recorded (record_bond_payment → bond_payments) lands in İsmayıl's
--    bell + web push — the same channel holders get their reminders on —
--    from 7 days before its due date until he records it.
--
--    Driven by the daily 06:00 cron (/api/payment-reminders), plus an
--    immediate re-sync from /api/admin/bonds right after a trade is
--    settled or a payment is recorded, so the reminder appears / clears
--    at once.
--
--    * Schedule: coupons on issue_date + n×period (the exact arithmetic
--      record_bond_payment accepts), nominal on maturity_date. Dates
--      before the series' first settled trade owe nothing (nobody held).
--    * A date is DONE once any bond_payments row exists for it — the
--      settings page's rule too (record_bond_payment writes a date for
--      all holders at once). A holder who joins afterwards must not
--      revive a recorded date as an overdue reminder.
--    * Owed on an open date = what record_bond_payment would pay right
--      now: each settled holder with effective units > 0. Zero-coupon
--      series (and amounts rounding to 0) owe nothing to remind about.
--    * One bell row per payment, keyed by its STAGE (soon / today / late):
--      each stage change is a new row → one push when the window opens,
--      one on the due day, one the day after if still unpaid. Re-syncs
--      update the text in place but re-flag it unread at most once a Baku
--      day, so a re-sync after recording another payment doesn't re-nag.
--    * Recipients: the server-controlled admin_users registry, not the
--      display-name match (user_metadata is user-editable — see
--      admin_hardening_and_offer_fixes). These rows carry holder names
--      and amounts.
--    * Own kind ('bond_due'): each reconcile deletes every row of its kind
--      outside its active set, so sharing a kind would let two pipelines
--      delete each other's reminders.
--
-- lib/bondPaymentsDue.ts mirrors bond_payment_reminders_due in the app
-- (the settings page lists the same payments without this migration);
-- tests/bondPaymentsDue.test.ts pins the two to the same answers.
--
-- 3. A record of every change to a money setting (settings_changes):
--    old value, new value, when, by whom — for the commission and the
--    deposit / credit rate tables. Written by the database itself, read
--    by the settings page ("Tarixçə").
-- ============================================================

-- ------------------------------------------------------------
-- 1. Commission: a fraction between 0 and 20 %.
-- ------------------------------------------------------------
alter table public.fund_config
  drop constraint if exists fund_config_commission_range;
alter table public.fund_config
  add constraint fund_config_commission_range
  check (commission >= 0 and commission <= 0.2);

-- ------------------------------------------------------------
-- 2. Bond payment reminders.
-- ------------------------------------------------------------
alter table public.notifications
  drop constraint if exists notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check
  check (kind in ('match','settled','payment_due','debt_notice','announcement','personal_debt','bond_due'));

-- AZN figures the way the app shows them: "1.234,56" (callers append
-- a no-break space + ₼, like formatAzn, so the symbol never wraps).
create or replace function public.az_money(p numeric)
returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select translate(to_char(round(p, 2), 'FM999,999,999,990.00'), ',.', '.,')
$$;

revoke execute on function public.az_money(numeric) from public, anon, authenticated;

-- Unrecorded payments due on or before p_today + p_window (overdue
-- ones included, however old), one row per (series, kind, due date)
-- with the per-holder breakdown. Internal: only the definer sync reads
-- it — it exposes holder names and amounts.
create or replace function public.bond_payment_reminders_due(
  p_today date, p_window int default 7)
returns table (
  series_id    uuid,
  series_name  text,
  payment_kind text,
  due_date     date,
  holders      int,
  total_azn    numeric,
  owed         jsonb)
language sql stable security definer set search_path = public, pg_temp as $$
  with sched as (
    select s.id, s.name, s.face_value_azn, s.coupon_rate_pct,
           s.coupon_period_months, d.due_date, d.kind
    from public.bond_series s
    cross join lateral (
      select (s.issue_date + make_interval(months => g.g * s.coupon_period_months))::date
               as due_date,
             'coupon'::text as kind
      from generate_series(1, 240) as g(g)
      union all
      select s.maturity_date, 'principal'::text
      where s.status = 'active'
    ) d
    -- A matured series' nominal is recorded by definition, but a final
    -- coupon left unrecorded past maturity is still owed.
    where s.status in ('active', 'matured')
      and (d.kind = 'principal' or s.coupon_rate_pct > 0)
      and d.due_date <= s.maturity_date
      and d.due_date <= p_today + p_window
      -- Nothing is owed for dates before the series had its first holder.
      and d.due_date >= (
        select min((coalesce(t.settled_at, t.created_at) at time zone 'Asia/Baku')::date)
        from public.bond_trades t
        where t.series_id = s.id and t.status = 'settled')
      -- Recorded dates are done (see the header).
      and not exists (
        select 1 from public.bond_payments p
        where p.series_id = s.id
          and p.payment_kind = d.kind
          and p.due_date = d.due_date)
  ),
  owed as (
    select sc.id, sc.name, sc.kind, sc.due_date, h.holder_name, h.units,
           -- Same rounding as record_bond_payment, per holder.
           case when sc.kind = 'coupon'
             then round(h.units * sc.face_value_azn * (sc.coupon_rate_pct / 100.0)
                        * (sc.coupon_period_months / 12.0), 2)
             else round(h.units * sc.face_value_azn, 2)
           end as amount_azn
    from sched sc
    cross join lateral (
      -- One row per holder however their name was cased/spaced across
      -- trades (bond_effective_units and the ledger's unique index both
      -- key on norm()).
      select b.buyer_name as holder_name,
             public.bond_effective_units(sc.id, b.buyer_name) as units
      from (select distinct on (public.norm(t.buyer_name)) t.buyer_name
            from public.bond_trades t
            where t.series_id = sc.id and t.status = 'settled'
            order by public.norm(t.buyer_name), t.created_at desc) b
    ) h
    where h.units > 0
  )
  select o.id, o.name, o.kind, o.due_date,
         count(*)::int, sum(o.amount_azn),
         jsonb_agg(jsonb_build_object(
           'holder', o.holder_name, 'units', o.units, 'amount_azn', o.amount_azn)
           order by o.amount_azn desc, o.holder_name)
  from owed o
  group by o.id, o.name, o.kind, o.due_date
  having sum(o.amount_azn) > 0
  order by o.due_date, o.name, o.kind
$$;

revoke execute on function public.bond_payment_reminders_due(date, int) from public, anon, authenticated;

-- Daily reconcile (cron-secret gated like sync_personal_debt_reminders):
-- upsert one bell row per owed payment for every admin, delete the
-- stale ones (recorded, or a stage that moved on), and hand back web-
-- push payloads only for rows newly inserted this run. p_dry_run
-- returns the would-be rows and writes nothing; only a dry run may
-- simulate another date (p_today), e.g. to check a maturity day ahead.
create or replace function public.sync_bond_payment_reminders(
  p_secret text, p_dry_run boolean default false, p_today date default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_secret   text;
  v_today    date := case when p_dry_run and p_today is not null
                        then p_today
                        else (now() at time zone 'Asia/Baku')::date end;
  v_keys     text[] := array[]::text[];
  v_active   int := 0;
  v_deleted  int := 0;
  v_pushes   jsonb := '[]'::jsonb;
  v_preview  jsonb := '[]'::jsonb;
  a          record;
  r          record;
  v_days     int;
  v_stage    text;
  v_key      text;
  v_tag      text;
  v_title    text;
  v_when     text;
  v_names    text;
  v_body     text;
  v_inserted boolean;
  v_subs     jsonb;
  v_unread   int;
begin
  select value into v_secret
    from private.app_secrets
   where name = 'payment_reminder_secret';
  if v_secret is null or p_secret is null or p_secret <> v_secret then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  for r in select * from public.bond_payment_reminders_due(v_today, 7) loop
    v_days := r.due_date - v_today;
    v_stage := case when v_days > 0 then 'soon' when v_days = 0 then 'today' else 'late' end;
    v_title := case
      when r.payment_kind = 'coupon' then case v_stage
        when 'soon' then 'Kupon ödənişi yaxınlaşır'
        when 'today' then 'Bu gün kupon ödənişi'
        else 'Kupon ödənişi gecikir' end
      else case v_stage
        when 'soon' then 'Nominal ödənişi yaxınlaşır'
        when 'today' then 'Bu gün nominal ödənişi'
        else 'Nominal ödənişi gecikir' end
    end;
    v_when := case
      when v_days > 0 then v_days || ' gün qalıb'
      when v_days = 0 then 'bu gün'
      else (-v_days) || ' gün gecikib'
    end;
    -- Who to pay, biggest first; four names, then a count.
    select string_agg(x.holder || ' ' || public.az_money(x.amount_azn) || chr(160) || '₼', ', ')
      into v_names
      from (select e->>'holder' as holder, (e->>'amount_azn')::numeric as amount_azn
              from jsonb_array_elements(r.owed) with ordinality as o(e, i)
             where o.i <= 4) x;
    v_body := r.series_name || ' · '
      || case when r.payment_kind = 'coupon' then 'kupon' else 'nominal dəyər' end
      || ' · ' || to_char(r.due_date, 'DD.MM.YYYY') || ' · ' || v_when
      || ' — ' || r.holders || ' sahib, cəmi ' || public.az_money(r.total_azn) || chr(160) || '₼: '
      || v_names
      || case when r.holders > 4 then ' və daha ' || (r.holders - 4) || ' nəfər' else '' end;
    -- The device-side tag is per PAYMENT (not per stage), so a later
    -- stage's banner replaces the earlier one instead of stacking.
    v_tag := 'irf-bond-due:' || r.series_id::text || ':' || r.payment_kind || ':' || r.due_date::text;

    if p_dry_run then
      v_preview := v_preview || jsonb_build_object(
        'series', r.series_name, 'kind', r.payment_kind, 'due_date', r.due_date,
        'stage', v_stage, 'title', v_title, 'body', v_body,
        'holders', r.holders, 'total_azn', r.total_azn, 'owed', r.owed);
      continue;
    end if;

    for a in select u.user_id from public.admin_users u loop
      v_key := a.user_id::text || ':bond-due:' || r.series_id::text || ':'
            || r.payment_kind || ':' || r.due_date::text || ':' || v_stage;

      insert into public.notifications (user_id, kind, title, body, dedupe_key, read, created_at)
      values (a.user_id, 'bond_due', v_title, v_body, v_key, false, now())
      -- Text always refreshes; unread + bubbling to the top only on the
      -- first sync of a Baku day (the morning cron), never on the
      -- admin route's same-day re-syncs.
      on conflict (dedupe_key) do update
        set title = excluded.title,
            body = excluded.body,
            read = case
              when (notifications.created_at at time zone 'Asia/Baku')::date < v_today
              then false else notifications.read end,
            created_at = case
              when (notifications.created_at at time zone 'Asia/Baku')::date < v_today
              then now() else notifications.created_at end
      returning (xmax = 0) into v_inserted;

      v_keys := v_keys || v_key;
      v_active := v_active + 1;

      if v_inserted then
        select coalesce(jsonb_agg(jsonb_build_object(
                 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
          into v_subs
          from public.push_subscriptions s
         where s.user_id = a.user_id;
        if jsonb_array_length(v_subs) > 0 then
          -- Same window the bell counts (and the app badge mirrors).
          select count(*) into v_unread
            from public.notifications
           where user_id = a.user_id and read = false
             and created_at >= now() - interval '3 days';
          v_pushes := v_pushes || jsonb_build_object(
            'subs', v_subs, 'title', v_title, 'body', v_body,
            'unread', v_unread, 'tag', v_tag);
        end if;
      end if;
    end loop;
  end loop;

  if p_dry_run then
    return jsonb_build_object('today', v_today, 'preview', v_preview);
  end if;

  with del as (
    delete from public.notifications
     where kind = 'bond_due'
       and not (dedupe_key = any(v_keys))
     returning 1
  )
  select count(*) into v_deleted from del;

  return jsonb_build_object(
    'active', v_active,
    'deleted', v_deleted,
    'pushes', v_pushes
  );
end;
$$;

revoke all on function public.sync_bond_payment_reminders(text, boolean, date) from public;
grant execute on function public.sync_bond_payment_reminders(text, boolean, date) to anon, authenticated;

-- ------------------------------------------------------------
-- 3. A record of every change to a money setting.
--
--    The settings page can now move the commission and the bank's rate
--    tables with one click, so each change leaves a row: what it was,
--    what it became, when, and which admin did it. The rows are written
--    here, in the database — a trigger on fund_config for the commission
--    (so a change made any other way, the SQL editor included, is caught
--    too) and admin_set_bank_product_terms for the rate tables — never
--    by the app. Clients cannot insert, change or delete a row; only an
--    admin can read them.
--
--    Nothing already booked is recomputed from these settings. An order
--    is priced when it is placed and its trade keeps that price; the
--    rate tables feed the calculators and the floor for new offers,
--    while every real account carries its own rate.
--
--    The nightly backup takes this table like any other (no
--    "backup: skip" comment): it is the only copy of this history.
-- ------------------------------------------------------------
create table if not exists public.settings_changes (
  id         bigint generated always as identity primary key,
  changed_at timestamptz not null default now(),
  -- The admin who made the change; null when it was made outside the app
  -- (the SQL editor, a migration).
  changed_by uuid,
  -- 'commission' | 'deposit_rates' | 'credit_rates'. Free text on purpose:
  -- a setting added later needs no change here (the page shows an
  -- unknown key raw).
  setting    text not null,
  old_value  jsonb,
  new_value  jsonb not null
);

comment on table public.settings_changes is
  'Audit trail of the money settings (commission, bank rate tables). Written only by the database: tg_fund_config_log_commission and admin_set_bank_product_terms.';

alter table public.settings_changes enable row level security;

drop policy if exists "settings_changes admin read" on public.settings_changes;
create policy "settings_changes admin read" on public.settings_changes
  for select to authenticated
  using ((select public.is_fund_admin()));

-- No insert / update / delete policy and no such grant: the only writers
-- are the two definer functions below.
revoke all on table public.settings_changes from public, anon, authenticated;
grant select on table public.settings_changes to authenticated;

-- The commission: fund_config has one writer today (sync_fund_state), but
-- the trigger does not care who writes.
create or replace function public.tg_fund_config_log_commission()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.settings_changes (changed_by, setting, old_value, new_value)
  values (auth.uid(), 'commission', to_jsonb(old.commission), to_jsonb(new.commission));
  return null;
end;
$$;

revoke all on function public.tg_fund_config_log_commission() from public, anon, authenticated;

drop trigger if exists fund_config_log_commission on public.fund_config;
create trigger fund_config_log_commission
  after update of commission on public.fund_config
  for each row
  when (old.commission is distinct from new.commission)
  execute function public.tg_fund_config_log_commission();

-- The rate tables: admin_set_bank_product_terms replaces a product's
-- whole table (delete + insert), so the record is taken here, once per
-- save, as the table before and after — the function as it is live
-- (20260714093000_bank_product_terms), plus the lines marked
-- "settings_changes". A save that changes nothing leaves no row.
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
