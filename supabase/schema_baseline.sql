-- İRF portal: schema baseline.
-- Generated from the live system catalog by private.schema_baseline(); do not edit by hand.
-- Structure only: no table rows and no secret values. Rebuild steps: supabase/RESTORE.md

set check_function_bodies = off;

-- Extensions
create extension if not exists pg_cron;
create extension if not exists pg_net;
create extension if not exists pg_stat_statements with schema extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists supabase_vault with schema vault;
create extension if not exists "uuid-ossp" with schema extensions;

-- Schemas
create schema if not exists private;

-- Sequences
create sequence public.price_history_id_seq as bigint increment by 1 minvalue 1 maxvalue 9223372036854775807 start with 1 cache 1;

-- Tables
create table private.app_secrets (
  name text not null,
  value text not null
);

create table public.admin_users (
  user_id uuid not null,
  note text,
  added_at timestamp with time zone default now() not null
);

create table public.bank_daily_snapshots (
  snapshot_date date not null,
  taken_at timestamp with time zone default now() not null,
  deposits_azn numeric not null,
  loans_azn numeric not null,
  bond_funding_azn numeric default 0 not null,
  asset_reserve_azn numeric default 0 not null,
  net_liquidity_azn numeric not null,
  unsettled_interest_azn numeric default 0 not null,
  unsettled_rewards_azn numeric default 0 not null
);

create table public.bank_interest_accruals (
  user_id uuid not null,
  accrual_date date not null,
  holder_name text default ''::text not null,
  base_azn numeric not null,
  amount_azn numeric not null,
  created_at timestamp with time zone default now() not null,
  settled_at timestamp with time zone
);

create table public.bank_product_terms (
  product text not null,
  term_months integer not null,
  annual_rate_pct numeric not null,
  updated_at timestamp with time zone default now() not null
);

create table public.bond_orders (
  id uuid default gen_random_uuid() not null,
  series_id uuid not null,
  user_id uuid not null,
  holder_name text not null,
  side text not null,
  units integer not null,
  remaining_units integer not null,
  price numeric not null,
  status text default 'open'::text not null,
  hidden boolean default false not null,
  created_at timestamp with time zone default now() not null
);

create table public.bond_payments (
  id uuid default gen_random_uuid() not null,
  series_id uuid not null,
  payment_kind text not null,
  due_date date not null,
  holder_name text not null,
  user_id uuid,
  units integer not null,
  amount_azn numeric not null,
  paid_at timestamp with time zone default now() not null,
  recorded_by uuid
);

create table public.bond_series (
  id uuid default gen_random_uuid() not null,
  name text not null,
  face_value_azn numeric not null,
  coupon_rate_pct numeric not null,
  coupon_period_months integer not null,
  issue_price_azn numeric not null,
  total_units integer not null,
  issue_date date default CURRENT_DATE not null,
  maturity_date date not null,
  status text default 'active'::text not null,
  created_at timestamp with time zone default now() not null,
  created_by uuid
);

create table public.bond_trades (
  id uuid default gen_random_uuid() not null,
  series_id uuid not null,
  buy_order_id uuid,
  sell_order_id uuid,
  buyer_user_id uuid,
  seller_user_id uuid,
  buyer_name text not null,
  seller_name text not null,
  units integer not null,
  price numeric not null,
  counterparty_kind text not null,
  status text default 'pending'::text not null,
  created_at timestamp with time zone default now() not null,
  settled_at timestamp with time zone,
  confirmed_by uuid
);

create table public.credit_offers (
  holder_name text not null,
  mode text not null,
  value numeric not null,
  updated_at timestamp with time zone default now() not null,
  updated_by uuid
);

create table public.daily_reward_claims (
  user_id uuid not null,
  claim_date date not null,
  holder_name text default ''::text not null,
  amount_azn numeric not null,
  created_at timestamp with time zone default now() not null,
  settled_at timestamp with time zone
);

create table public.extended_hours_history (
  bucket_start timestamp with time zone not null,
  mode text not null,
  change_pct numeric not null,
  recorded_at timestamp with time zone default now() not null
);

create table public.external_users (
  user_id uuid not null,
  note text,
  added_at timestamp with time zone default now() not null
);

create table public.fund_config (
  id integer default 1 not null,
  principal_name text default 'İSMAYIL SÜLEYMAN'::text not null,
  total_units numeric default 0 not null,
  unit_price numeric default 0 not null,
  commission numeric default 0.03 not null,
  float_cap_pct numeric default 0.10 not null,
  updated_at timestamp with time zone default now() not null,
  external_cap_pct numeric default 0.02 not null
);

create table public.fund_minute_snapshots (
  minute_bucket timestamp with time zone not null,
  taken_at timestamp with time zone default now() not null,
  unit_price_azn numeric not null,
  fund_total_azn numeric not null,
  delta_azn numeric default 0 not null,
  mode text,
  holders jsonb default '[]'::jsonb not null
);

create table public.fund_news (
  id uuid default gen_random_uuid() not null,
  title text not null,
  body text not null,
  image_url text,
  created_by uuid,
  created_at timestamp with time zone default now() not null,
  ticker text
);

create table public.fund_settings (
  key text not null,
  value text default ''::text not null,
  updated_at timestamp with time zone default now() not null
);

create table public.momentum_week_history (
  week_start date not null,
  symbol text not null,
  score numeric not null,
  rank integer not null,
  close_call boolean default false not null,
  recorded_at timestamp with time zone default now() not null,
  above_200 boolean,
  beats_spy boolean,
  ret_13w numeric,
  ret_4w numeric
);

create table public.notifications (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  kind text not null,
  trade_id uuid,
  title text not null,
  body text not null,
  read boolean default false not null,
  created_at timestamp with time zone default now() not null,
  dedupe_key text
);

create table public.opening_balances (
  holder_name text not null,
  opening_units numeric default 0 not null,
  synced_at timestamp with time zone default now() not null
);

create table public.orders (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  holder_name text not null,
  side text not null,
  units numeric not null,
  remaining_units numeric not null,
  price numeric not null,
  status text default 'open'::text not null,
  created_at timestamp with time zone default now() not null,
  hidden boolean default false not null
);

create table public.personal_debts (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  title text not null,
  amount_azn numeric,
  due_date date not null,
  note text,
  remind_days_before integer default 3 not null,
  recurring_monthly boolean default false not null,
  paid_at timestamp with time zone,
  created_at timestamp with time zone default now() not null,
  installments_total integer,
  installments_paid integer default 0 not null
);

create table public.price_history (
  id bigint default nextval('public.price_history_id_seq'::regclass) not null,
  label text not null,
  price numeric(10,4) not null,
  recorded_at date default CURRENT_DATE not null
);

create table public.push_subscriptions (
  endpoint text not null,
  user_id uuid not null,
  p256dh text not null,
  auth text not null,
  created_at timestamp with time zone default now() not null
);

create table public.registrations (
  user_id uuid not null,
  email text,
  first_name text not null,
  last_name text not null,
  requested_at timestamp with time zone default now() not null
);

create table public.trades (
  id uuid default gen_random_uuid() not null,
  buy_order_id uuid,
  sell_order_id uuid,
  buyer_user_id uuid,
  seller_user_id uuid,
  buyer_name text not null,
  seller_name text not null,
  units numeric not null,
  price numeric not null,
  counterparty_kind text not null,
  status text default 'pending'::text not null,
  created_at timestamp with time zone default now() not null,
  settled_at timestamp with time zone,
  confirmed_by uuid
);

-- Sequence ownership
alter sequence public.price_history_id_seq owned by public.price_history.id;

-- Functions
CREATE OR REPLACE FUNCTION public.accrue_bank_interest(p_holder_name text DEFAULT ''::text, p_deposit_azn numeric DEFAULT 0)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid       uuid := auth.uid();
  v_yesterday date := (now() at time zone 'Asia/Baku')::date - 1;
  v_start     date;
  -- 10% effective annual → daily rate is the 365th root.
  v_rate      numeric := power(1.10::numeric, 1::numeric / 365::numeric) - 1;
  v_running   numeric;
  v_amt       numeric;
  v_day       date;
  v_days      int := 0;
  v_accrued   numeric := 0;
  v_deposit   numeric := least(greatest(coalesce(p_deposit_azn, 0), 0), 100000);
begin
  if v_uid is null then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  select coalesce(max(accrual_date), v_yesterday - 1) + 1
    into v_start
  from public.bank_interest_accruals
  where user_id = v_uid;
  if v_start < v_yesterday - 59 then
    v_start := v_yesterday - 59;
  end if;

  if v_start <= v_yesterday then
    v_running := v_deposit
      + coalesce((select sum(amount_azn) from public.daily_reward_claims
                   where user_id = v_uid and settled_at is null), 0)
      + coalesce((select sum(amount_azn) from public.bank_interest_accruals
                   where user_id = v_uid and settled_at is null), 0);
    v_day := v_start;
    while v_day <= v_yesterday and v_running > 0 loop
      v_amt := round(v_running * v_rate, 4);
      exit when v_amt <= 0;
      insert into public.bank_interest_accruals
        (user_id, accrual_date, holder_name, base_azn, amount_azn)
      values
        (v_uid, v_day, left(coalesce(trim(p_holder_name), ''), 80),
         round(v_running, 2), v_amt)
      on conflict (user_id, accrual_date) do nothing;
      if found then
        v_days := v_days + 1;
        v_accrued := v_accrued + v_amt;
      end if;
      v_running := v_running + v_amt;
      v_day := v_day + 1;
    end loop;
  end if;

  return json_build_object(
    'accrued_days', v_days,
    'accrued_azn', v_accrued,
    'unsettled_azn', (
      select coalesce(sum(amount_azn), 0)
      from public.bank_interest_accruals
      where user_id = v_uid and settled_at is null
    )
  );
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_approve_registration(p_user_id uuid, p_full_name text, p_external boolean)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_name text := regexp_replace(btrim(coalesce(p_full_name, '')), '\s+', ' ', 'g');
begin
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if v_name = '' or length(v_name) > 120 then
    raise exception 'Ad düzgün deyil';
  end if;
  if not exists (select 1 from public.registrations r where r.user_id = p_user_id) then
    raise exception 'Sorğu tapılmadı';
  end if;
  if exists (
    select 1 from auth.users u
     where u.id <> p_user_id
       and public.norm(coalesce(u.raw_user_meta_data ->> 'full_name', '')) = public.norm(v_name)
  ) then
    raise exception 'Bu adla giriş artıq var — mövcud profilə bağlayın';
  end if;
  update auth.users
     set raw_user_meta_data =
           coalesce(raw_user_meta_data, '{}'::jsonb)
           || jsonb_build_object('full_name', v_name)
   where id = p_user_id;
  if coalesce(p_external, false) then
    insert into public.external_users (user_id, note)
    values (p_user_id, 'approved from a Google registration')
    on conflict (user_id) do nothing;
  end if;
  delete from public.registrations where user_id = p_user_id;
  return json_build_object('full_name', v_name, 'external', coalesce(p_external, false));
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_broadcast_notification(p_title text, p_body text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_title text := coalesce(nullif(btrim(p_title), ''), 'Elan');
  v_count int;
  v_subs  jsonb;
begin
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_body is null or btrim(p_body) = '' then
    raise exception 'message required';
  end if;

  insert into public.notifications (user_id, kind, title, body)
  select u.id, 'announcement', v_title, p_body
  from auth.users u;
  get diagnostics v_count = row_count;

  select coalesce(jsonb_agg(jsonb_build_object(
           'endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth,
           'unread', (select count(*) from public.notifications n
                       where n.user_id = ps.user_id and not n.read
                         and n.created_at >= now() - interval '3 days'))), '[]'::jsonb)
    into v_subs
  from public.push_subscriptions ps;

  return jsonb_build_object('sent', v_count, 'subs', v_subs);
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_cancel_bond_series(p_series_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s record; v_trades int;
begin
  if not public.is_fund_admin() then raise exception 'not authorized' using errcode='42501'; end if;
  select * into s from public.bond_series where id = p_series_id for update;
  if not found then raise exception 'Seriya tapılmadı'; end if;
  if s.status <> 'active' then raise exception 'Seriya aktiv deyil (status: %)', s.status; end if;
  select count(*) into v_trades from public.bond_trades
  where series_id = p_series_id and status in ('pending','settled');
  if v_trades > 0 then
    raise exception 'Əqdləri olan seriya ləğv edilə bilməz (% əqd)', v_trades;
  end if;
  update public.bond_orders set status='cancelled', remaining_units=0
  where series_id = p_series_id and status in ('open','partial');
  update public.bond_series set status='cancelled' where id = p_series_id;
  return json_build_object('ok', true);
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_delete_credit_offer(p_holder text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_count int;
begin
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  delete from public.credit_offers where holder_name = btrim(p_holder);
  get diagnostics v_count = row_count;
  return json_build_object('ok', true, 'deleted', v_count);
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_issue_bond_series(p_name text, p_face_value numeric, p_coupon_rate_pct numeric, p_coupon_period_months integer, p_term_months integer, p_issue_price numeric, p_total_units numeric)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_id uuid;
  v_today date := (now() at time zone 'Asia/Baku')::date;
  v_maturity date;
begin
  if not public.is_fund_admin() then raise exception 'not authorized' using errcode='42501'; end if;
  if p_name is null or btrim(p_name) = '' then raise exception 'Seriya adı tələb olunur'; end if;
  if p_face_value is null or p_face_value <= 0 then raise exception 'Nominal dəyər müsbət olmalıdır'; end if;
  if p_coupon_rate_pct is null or p_coupon_rate_pct < 0 or p_coupon_rate_pct > 100 then
    raise exception 'Kupon faizi 0 ilə 100 arasında olmalıdır';
  end if;
  if p_term_months is null or p_term_months <= 0 or p_term_months > 240 then
    raise exception 'Müddət 1 ilə 240 ay arasında olmalıdır';
  end if;
  if p_coupon_period_months is null or p_coupon_period_months <= 0
     or p_coupon_period_months > p_term_months
     or p_term_months % p_coupon_period_months <> 0 then
    raise exception 'Kupon dövrü müddəti tam bölməlidir (müddət % ay)', p_term_months;
  end if;
  if p_issue_price is null or p_issue_price < round(p_face_value * 0.1, 2)
     or p_issue_price > round(p_face_value * 2, 2) then
    raise exception 'Buraxılış qiyməti nominalın 10%% ilə 200%%-i arasında olmalıdır';
  end if;
  if p_total_units is null or p_total_units < 1 or p_total_units <> trunc(p_total_units) then
    raise exception 'İstiqraz sayı müsbət tam ədəd olmalıdır';
  end if;

  v_maturity := (v_today + make_interval(months => p_term_months))::date;

  insert into public.bond_series
    (name, face_value_azn, coupon_rate_pct, coupon_period_months,
     issue_price_azn, total_units, issue_date, maturity_date, created_by)
  values
    (btrim(p_name), p_face_value, p_coupon_rate_pct, p_coupon_period_months,
     p_issue_price, p_total_units::int, v_today, v_maturity, auth.uid())
  returning id into v_id;

  return json_build_object('ok', true, 'series_id', v_id, 'maturity_date', v_maturity);
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_link_registration(p_user_id uuid, p_target_user_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_target_name text;
  v_moved       int;
begin
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_user_id is null or p_target_user_id is null or p_user_id = p_target_user_id then
    raise exception 'Yanlış sorğu';
  end if;
  if not exists (select 1 from public.registrations r where r.user_id = p_user_id) then
    raise exception 'Sorğu tapılmadı';
  end if;
  select nullif(btrim(u.raw_user_meta_data ->> 'full_name'), '')
    into v_target_name
    from auth.users u where u.id = p_target_user_id;
  if v_target_name is null then
    raise exception 'Hədəf profil təsdiqlənmiş giriş deyil';
  end if;
  if exists (
    select 1 from auth.identities a
      join auth.identities b on b.provider = a.provider
     where a.user_id = p_target_user_id and b.user_id = p_user_id
  ) then
    raise exception 'Hədəf profildə bu provayderlə giriş artıq var';
  end if;
  update auth.identities
     set user_id = p_target_user_id, updated_at = now()
   where user_id = p_user_id;
  get diagnostics v_moved = row_count;
  if v_moved = 0 then
    raise exception 'Köçürüləcək giriş tapılmadı';
  end if;
  delete from auth.users where id = p_user_id;
  return json_build_object('target_name', v_target_name, 'moved', v_moved);
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_app_users()
 RETURNS TABLE(user_id uuid, email text, display_name text, is_admin boolean, external boolean, created_at timestamp with time zone, last_sign_in_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  return query
  select u.id,
         u.email::text,
         nullif(btrim(coalesce(
           u.raw_user_meta_data ->> 'full_name',
           u.raw_user_meta_data ->> 'name',
           u.raw_user_meta_data ->> 'display_name', '')), '') as display_name,
         (a.user_id is not null) as is_admin,
         (e.user_id is not null) as external,
         u.created_at,
         u.last_sign_in_at
    from auth.users u
    left join public.admin_users    a on a.user_id = u.id
    left join public.external_users e on e.user_id = u.id
   order by u.created_at;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_registrations()
 RETURNS TABLE(user_id uuid, email text, first_name text, last_name text, requested_at timestamp with time zone, providers text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  return query
  select r.user_id, r.email, r.first_name, r.last_name, r.requested_at,
         (select string_agg(i.provider, ', ' order by i.provider)
            from auth.identities i where i.user_id = r.user_id) as providers
    from public.registrations r
   order by r.requested_at;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_push_context(p_secret text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_secret text;
  v_admin  uuid;
  v_unread int := 0;
  v_subs   jsonb := '[]'::jsonb;
begin
  select value into v_secret
    from private.app_secrets
   where name = 'payment_reminder_secret';
  if v_secret is null or p_secret is null or p_secret <> v_secret then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  v_admin := public.fund_admin_user_id();
  if v_admin is null then
    return json_build_object('unread', 0, 'subs', '[]'::jsonb);
  end if;

  select count(*) into v_unread from public.notifications
  where user_id = v_admin and read = false
    and created_at >= now() - interval '3 days';

  select coalesce(jsonb_agg(jsonb_build_object(
    'endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth)), '[]'::jsonb)
  into v_subs
  from public.push_subscriptions ps where ps.user_id = v_admin;

  return json_build_object('unread', v_unread, 'subs', v_subs);
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_reject_registration(p_user_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if not exists (select 1 from public.registrations r where r.user_id = p_user_id) then
    raise exception 'Sorğu tapılmadı';
  end if;
  if exists (select 1 from public.admin_users a where a.user_id = p_user_id) then
    raise exception 'Admin girişi silinə bilməz';
  end if;
  delete from auth.users where id = p_user_id;
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_send_debt_notice(p_holder_name text, p_title text, p_body text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid    uuid;
  v_subs   jsonb := '[]'::jsonb;
  v_unread int := 0;
begin
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  select u.id into v_uid
    from auth.users u
   where public.norm(coalesce(
           u.raw_user_meta_data ->> 'full_name',
           u.raw_user_meta_data ->> 'name',
           u.raw_user_meta_data ->> 'display_name', '')) = public.norm(p_holder_name)
   order by u.created_at limit 1;
  if v_uid is null then
    return jsonb_build_object('sent', false, 'unread', 0, 'subs', '[]'::jsonb);
  end if;

  insert into public.notifications (user_id, kind, title, body)
  values (v_uid, 'debt_notice', p_title, p_body);

  select coalesce(jsonb_agg(jsonb_build_object(
           'endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)), '[]'::jsonb)
    into v_subs
    from public.push_subscriptions where user_id = v_uid;
  select count(*) into v_unread
    from public.notifications
   where user_id = v_uid and read = false and created_at >= now() - interval '3 days';

  return jsonb_build_object('sent', true, 'unread', v_unread, 'subs', v_subs);
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_send_user_notice(p_holder_name text, p_title text, p_body text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid    uuid;
  v_subs   jsonb := '[]'::jsonb;
  v_unread int := 0;
  v_title  text := coalesce(nullif(btrim(p_title), ''), 'Elan');
begin
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_body is null or btrim(p_body) = '' then
    raise exception 'message required';
  end if;

  select u.id into v_uid
    from auth.users u
   where public.norm(coalesce(
           u.raw_user_meta_data ->> 'full_name',
           u.raw_user_meta_data ->> 'name',
           u.raw_user_meta_data ->> 'display_name', '')) = public.norm(p_holder_name)
   order by u.created_at limit 1;
  if v_uid is null then
    return jsonb_build_object('sent', false, 'unread', 0, 'subs', '[]'::jsonb);
  end if;

  insert into public.notifications (user_id, kind, title, body)
  values (v_uid, 'announcement', v_title, p_body);

  select coalesce(jsonb_agg(jsonb_build_object(
           'endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)), '[]'::jsonb)
    into v_subs
    from public.push_subscriptions where user_id = v_uid;
  select count(*) into v_unread
    from public.notifications
   where user_id = v_uid and not read and created_at >= now() - interval '3 days';

  return jsonb_build_object('sent', true, 'unread', v_unread, 'subs', v_subs);
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_bank_product_terms(p_product text, p_terms jsonb)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_count int;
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

  delete from public.bank_product_terms where product = p_product;

  insert into public.bank_product_terms (product, term_months, annual_rate_pct, updated_at)
  select p_product, x.term_months, x.annual_rate_pct, now()
  from jsonb_to_recordset(p_terms) as x(term_months int, annual_rate_pct numeric)
  where x.term_months is not null and x.annual_rate_pct is not null;

  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'Heç bir keçərli sətir tapılmadı';
  end if;

  return json_build_object('ok', true, 'product', p_product, 'count', v_count);
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_set_credit_offer(p_holder text, p_mode text, p_value numeric)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_holder is null or btrim(p_holder) = '' then
    raise exception 'Hesab adı tələb olunur';
  end if;
  if p_mode not in ('azn', 'pct') then
    raise exception 'Rejim azn və ya pct olmalıdır';
  end if;
  if p_value is null or p_value <= 0 then
    raise exception 'Məbləğ müsbət olmalıdır';
  end if;
  if p_mode = 'pct' and p_value > 100 then
    raise exception 'Faiz 100-dən böyük ola bilməz';
  end if;
  if p_mode = 'azn' and p_value > 1000000 then
    raise exception 'Məbləğ 1.000.000 ₼ həddini aşır';
  end if;

  insert into public.credit_offers (holder_name, mode, value, updated_at, updated_by)
  values (btrim(p_holder), p_mode, p_value, now(), auth.uid())
  on conflict (holder_name) do update
    set mode = excluded.mode,
        value = excluded.value,
        updated_at = now(),
        updated_by = excluded.updated_by;

  return json_build_object('ok', true);
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_set_external(p_user_id uuid, p_external boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_user_id is null or p_external is null then
    raise exception 'Yanlış sorğu';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'Öz girişinizi dəyişə bilməzsiniz';
  end if;
  if exists (select 1 from public.admin_users a where a.user_id = p_user_id) then
    raise exception 'Admin girişi kənar üzv ola bilməz';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'İstifadəçi tapılmadı';
  end if;

  if p_external then
    insert into public.external_users (user_id, note)
    values (p_user_id, 'set from the /bank cabinet')
    on conflict (user_id) do nothing;
  else
    delete from public.external_users where user_id = p_user_id;
  end if;

  return p_external;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_settle_bank_interest(p_holder_name text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_count int;
  v_total numeric;
begin
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  select count(*), coalesce(sum(amount_azn), 0)
    into v_count, v_total
  from public.bank_interest_accruals
  where settled_at is null
    and (p_holder_name is null or holder_name = p_holder_name);

  update public.bank_interest_accruals
     set settled_at = now()
   where settled_at is null
     and (p_holder_name is null or holder_name = p_holder_name);

  return json_build_object(
    'ok', true,
    'settled_count', v_count,
    'settled_azn', v_total
  );
end; $function$;

CREATE OR REPLACE FUNCTION public.admin_settle_daily_rewards(p_holder_name text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_count int;
  v_total numeric;
begin
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  select count(*), coalesce(sum(amount_azn), 0)
    into v_count, v_total
  from public.daily_reward_claims
  where settled_at is null
    and (p_holder_name is null or holder_name = p_holder_name);

  update public.daily_reward_claims
     set settled_at = now()
   where settled_at is null
     and (p_holder_name is null or holder_name = p_holder_name);

  return json_build_object(
    'ok', true,
    'settled_count', v_count,
    'settled_azn', v_total
  );
end; $function$;

CREATE OR REPLACE FUNCTION public.available_to_sell(p_holder text)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select
    public.effective_units(p_holder)
    - coalesce((select sum(o.remaining_units) from public.orders o
                where o.side='sell' and o.status in ('open','partial') and o.hidden = false
                  and public.norm(o.holder_name) = public.norm(p_holder)), 0)
    - coalesce((select sum(t.units) from public.trades t
                where t.status='pending' and public.norm(t.seller_name) = public.norm(p_holder)), 0)
$function$;

CREATE OR REPLACE FUNCTION public.bank_founder_position()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with p as (
    select principal_name as raw, public.norm(principal_name) as n
    from public.fund_config
    where id = 1
  )
  select json_build_object(
    'principal_name', (select raw from p),
    'bond_units', coalesce((
      select json_agg(json_build_object(
        'series_name', s.name,
        'units', public.bond_effective_units(s.id, (select raw from p)),
        'proceeds_azn', coalesce((
          select sum(t.units * t.price)
          from public.bond_trades t, p
          where t.series_id = s.id
            and t.status = 'settled'
            and t.counterparty_kind = 'primary'
            and public.norm(t.buyer_name) = p.n), 0),
        'face_value_azn', s.face_value_azn))
      from public.bond_series s
      where s.status = 'active'), '[]'::json),
    'interest_unsettled', coalesce((
      select sum(a.amount_azn) from public.bank_interest_accruals a, p
      where a.settled_at is null and public.norm(a.holder_name) = p.n), 0),
    'interest_settled', coalesce((
      select sum(a.amount_azn) from public.bank_interest_accruals a, p
      where a.settled_at is not null and public.norm(a.holder_name) = p.n), 0),
    'rewards_unsettled', coalesce((
      select sum(c.amount_azn) from public.daily_reward_claims c, p
      where c.settled_at is null and public.norm(c.holder_name) = p.n), 0),
    'rewards_settled', coalesce((
      select sum(c.amount_azn) from public.daily_reward_claims c, p
      where c.settled_at is not null and public.norm(c.holder_name) = p.n), 0)
  );
$function$;

CREATE OR REPLACE FUNCTION public.bank_unsettled_totals()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select json_build_object(
    'interest_unsettled', coalesce((select sum(amount_azn)
      from public.bank_interest_accruals where settled_at is null), 0),
    'interest_settled', coalesce((select sum(amount_azn)
      from public.bank_interest_accruals where settled_at is not null), 0),
    'rewards_unsettled', coalesce((select sum(amount_azn)
      from public.daily_reward_claims where settled_at is null), 0),
    'rewards_settled', coalesce((select sum(amount_azn)
      from public.daily_reward_claims where settled_at is not null), 0)
  );
$function$;

CREATE OR REPLACE FUNCTION public.bond_available_to_sell(p_series uuid, p_holder text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select
    public.bond_effective_units(p_series, p_holder)
    - coalesce((select sum(o.remaining_units) from public.bond_orders o
                where o.series_id = p_series and o.side = 'sell'
                  and o.status in ('open','partial') and o.hidden = false
                  and public.norm(o.holder_name) = public.norm(p_holder)), 0)::int
    - coalesce((select sum(t.units) from public.bond_trades t
                where t.series_id = p_series and t.status = 'pending'
                  and t.counterparty_kind = 'p2p'
                  and public.norm(t.seller_name) = public.norm(p_holder)), 0)::int
$function$;

CREATE OR REPLACE FUNCTION public.bond_effective_units(p_series uuid, p_holder text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select
    coalesce((select sum(t.units) from public.bond_trades t
              where t.series_id = p_series and t.status = 'settled'
                and public.norm(t.buyer_name) = public.norm(p_holder)), 0)::int
    - coalesce((select sum(t.units) from public.bond_trades t
                where t.series_id = p_series and t.status = 'settled'
                  and t.counterparty_kind = 'p2p'
                  and public.norm(t.seller_name) = public.norm(p_holder)), 0)::int
$function$;

CREATE OR REPLACE FUNCTION public.bond_funding_azn()
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(sum(t.units * t.price), 0)
  from public.bond_trades t
  join public.bond_series s on s.id = t.series_id
  where t.counterparty_kind = 'primary'
    and t.status = 'settled'
    and s.status = 'active'
$function$;

CREATE OR REPLACE FUNCTION public.bond_funding_breakdown()
 RETURNS TABLE(name text, settled_units integer, proceeds_azn numeric, face_value_azn numeric, coupon_rate_pct numeric, coupon_period_months integer, issue_date date, maturity_date date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select s.name,
         coalesce(sum(t.units), 0)::int as settled_units,
         coalesce(sum(t.units * t.price), 0) as proceeds_azn,
         s.face_value_azn, s.coupon_rate_pct, s.coupon_period_months,
         s.issue_date, s.maturity_date
  from public.bond_series s
  left join public.bond_trades t
    on t.series_id = s.id
   and t.counterparty_kind = 'primary'
   and t.status = 'settled'
  where s.status = 'active'
  group by s.id, s.name, s.face_value_azn, s.coupon_rate_pct,
           s.coupon_period_months, s.issue_date, s.maturity_date
$function$;

CREATE OR REPLACE FUNCTION public.bond_market_status()
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_holder text := coalesce(
    auth.jwt() -> 'user_metadata' ->> 'full_name',
    auth.jwt() -> 'user_metadata' ->> 'name',
    auth.jwt() -> 'user_metadata' ->> 'display_name');
  v_today date := (now() at time zone 'Asia/Baku')::date;
  v_series jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id,
      'name', s.name,
      'face_value_azn', s.face_value_azn,
      'coupon_rate_pct', s.coupon_rate_pct,
      'coupon_period_months', s.coupon_period_months,
      'issue_price_azn', s.issue_price_azn,
      'total_units', s.total_units,
      'issue_date', s.issue_date,
      'maturity_date', s.maturity_date,
      'status', s.status,
      'primary_sold', pa.sold,
      'primary_available', greatest(s.total_units - pa.sold, 0),
      'next_coupon_date', nc.next_coupon_date,
      'best_bid', bb.p,
      'best_ask', ba.p,
      'my_units', public.bond_effective_units(s.id, v_holder),
      'my_available', public.bond_available_to_sell(s.id, v_holder)
    ) order by s.created_at desc), '[]'::jsonb)
  into v_series
  from public.bond_series s
  cross join lateral (
    select coalesce(sum(t.units), 0)::int as sold
    from public.bond_trades t
    where t.series_id = s.id and t.counterparty_kind = 'primary'
      and t.status in ('pending','settled')
  ) pa
  cross join lateral (
    select min((s.issue_date + make_interval(months => g.g * s.coupon_period_months))::date) as next_coupon_date
    from generate_series(1, 240) as g(g)
    where (s.issue_date + make_interval(months => g.g * s.coupon_period_months))::date > v_today
      and (s.issue_date + make_interval(months => g.g * s.coupon_period_months))::date <= s.maturity_date
  ) nc
  cross join lateral (
    select max(o.price) as p from public.bond_orders o
    where o.series_id = s.id and o.side = 'buy'
      and o.status in ('open','partial') and o.remaining_units > 0 and o.hidden = false
  ) bb
  cross join lateral (
    select min(o.price) as p from public.bond_orders o
    where o.series_id = s.id and o.side = 'sell'
      and o.status in ('open','partial') and o.remaining_units > 0 and o.hidden = false
  ) ba;

  return json_build_object('is_admin', public.is_fund_admin(), 'series', v_series);
end; $function$;

CREATE OR REPLACE FUNCTION public.bond_order_book(p_series_id uuid)
 RETURNS TABLE(side text, price numeric, units integer, holder_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select o.side, o.price, o.remaining_units as units, o.holder_name
  from public.bond_orders o
  where o.series_id = p_series_id
    and o.status in ('open','partial') and o.remaining_units > 0
    and o.hidden = false
  order by case when o.side = 'buy' then 0 else 1 end, o.price desc, o.created_at
$function$;

CREATE OR REPLACE FUNCTION public.bond_primary_available(p_series uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select greatest(
    coalesce((select s.total_units from public.bond_series s where s.id = p_series), 0)
    - coalesce((select sum(t.units) from public.bond_trades t
                where t.series_id = p_series and t.counterparty_kind = 'primary'
                  and t.status in ('pending','settled')), 0), 0)::int
$function$;

CREATE OR REPLACE FUNCTION public.cancel_bond_order(p_order_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_uid uuid := auth.uid(); r record;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode='42501'; end if;
  select * into r from public.bond_orders where id = p_order_id for update;
  if not found then raise exception 'Sifariş tapılmadı'; end if;
  if r.user_id <> v_uid and not public.is_fund_admin() then
    raise exception 'not your order' using errcode='42501';
  end if;
  if r.status not in ('open','partial') then
    raise exception 'Sifariş ləğv edilə bilməz (status: %)', r.status;
  end if;
  update public.bond_orders set status='cancelled', remaining_units=0 where id = p_order_id;
  return json_build_object('ok', true);
end; $function$;

CREATE OR REPLACE FUNCTION public.cancel_order(p_order_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_uid uuid := auth.uid(); r record;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode='42501'; end if;
  select * into r from public.orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;
  if r.user_id <> v_uid and not public.is_fund_admin() then
    raise exception 'not your order' using errcode='42501';
  end if;
  if r.status not in ('open','partial') then
    raise exception 'order cannot be cancelled (status %)', r.status;
  end if;
  update public.orders set status='cancelled', remaining_units=0 where id = p_order_id;
  return json_build_object('ok', true);
end; $function$;

CREATE OR REPLACE FUNCTION public.claim_daily_reward(p_holder_name text DEFAULT ''::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid      uuid := auth.uid();
  v_today    date := (now() at time zone 'Asia/Baku')::date;
  v_amount   numeric := 0.10;
  v_inserted boolean := false;
begin
  if v_uid is null then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  insert into public.daily_reward_claims (user_id, claim_date, holder_name, amount_azn)
  values (v_uid, v_today, left(coalesce(trim(p_holder_name), ''), 80), v_amount)
  on conflict (user_id, claim_date) do nothing;
  v_inserted := found;

  return json_build_object(
    'claimed', v_inserted,
    'claim_date', v_today,
    'amount_azn', v_amount,
    'total_azn', (
      select coalesce(sum(amount_azn), 0)
      from public.daily_reward_claims
      where user_id = v_uid
    )
  );
end; $function$;

CREATE OR REPLACE FUNCTION public.clear_my_notifications()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid   uuid := auth.uid();
  v_count int;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  with del as (
    delete from public.notifications where user_id = v_uid returning 1
  )
  select count(*) into v_count from del;
  return v_count;
end;
$function$;

CREATE OR REPLACE FUNCTION public.committed_public_units()
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_principal text; v_total numeric; v_pu numeric; v_pb numeric; v_ps numeric;
begin
  select principal_name, total_units into v_principal, v_total from public.fund_config where id=1;
  v_pu := public.effective_units(v_principal);
  select coalesce(sum(units),0) into v_pb from public.trades
    where status='pending' and public.norm(buyer_name)=public.norm(v_principal);
  select coalesce(sum(units),0) into v_ps from public.trades
    where status='pending' and public.norm(seller_name)=public.norm(v_principal);
  return coalesce(v_total,0) - (v_pu + v_pb - v_ps);
end; $function$;

CREATE OR REPLACE FUNCTION public.confirm_bond_trade(p_trade_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t record;
begin
  if not public.is_fund_admin() then raise exception 'not authorized' using errcode='42501'; end if;
  select * into t from public.bond_trades where id = p_trade_id for update;
  if not found then raise exception 'Əqd tapılmadı'; end if;
  if t.status <> 'pending' then raise exception 'Əqd gözləmədə deyil (status: %)', t.status; end if;
  update public.bond_trades set status='settled', settled_at=now(), confirmed_by=auth.uid()
  where id = p_trade_id;
  return json_build_object('ok', true);
end; $function$;

CREATE OR REPLACE FUNCTION public.confirm_trade(p_trade_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t record;
begin
  if not public.is_fund_admin() then raise exception 'not authorized' using errcode='42501'; end if;
  select * into t from public.trades where id = p_trade_id for update;
  if not found then raise exception 'trade not found'; end if;
  if t.status <> 'pending' then raise exception 'trade is not pending (status %)', t.status; end if;
  update public.trades set status='settled', settled_at=now(), confirmed_by=auth.uid()
  where id = p_trade_id;
  return json_build_object('ok', true);
end; $function$;

CREATE OR REPLACE FUNCTION public.create_payment_notification(p_name text, p_title text, p_body text, p_dedupe_suffix text, p_secret text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_secret text;
  v_uid    uuid;
  v_key    text;
  v_ins    uuid;
begin
  select value into v_secret
    from private.app_secrets
   where name = 'payment_reminder_secret';

  if v_secret is null or p_secret is null or p_secret <> v_secret then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  select u.id into v_uid
    from auth.users u
   where public.norm(coalesce(
           u.raw_user_meta_data ->> 'full_name',
           u.raw_user_meta_data ->> 'name',
           u.raw_user_meta_data ->> 'display_name', '')) = public.norm(p_name)
   order by u.created_at
   limit 1;

  if v_uid is null then
    return false;
  end if;

  v_key := v_uid::text || ':' || coalesce(p_dedupe_suffix, '');

  insert into public.notifications (user_id, kind, title, body, dedupe_key)
  values (v_uid, 'payment_due', p_title, p_body, v_key)
  on conflict (dedupe_key) do nothing
  returning id into v_ins;

  return v_ins is not null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.credit_offer_interest(p_amount_azn numeric)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid    uuid := auth.uid();
  v_holder text;
  v_offer  record;
  v_admin  uuid;
  v_key    text;
  v_inserted boolean := false;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  v_holder := coalesce(
    auth.jwt() -> 'user_metadata' ->> 'full_name',
    auth.jwt() -> 'user_metadata' ->> 'name',
    auth.jwt() -> 'user_metadata' ->> 'display_name');
  if v_holder is null or btrim(v_holder) = '' then
    raise exception 'Hesabınızda ad göstərilməyib';
  end if;
  if p_amount_azn is null or p_amount_azn <= 0 or p_amount_azn > 1000000 then
    raise exception 'Yanlış məbləğ';
  end if;

  select o.* into v_offer
  from public.credit_offers o
  where public.norm(o.holder_name) = public.norm(v_holder)
  limit 1;
  if not found then
    raise exception 'Sizin üçün aktiv kredit təklifi yoxdur';
  end if;
  -- Fixed offers: the pinged figure must BE the offer.
  if v_offer.mode = 'azn' and p_amount_azn <> floor(v_offer.value) then
    raise exception 'Yanlış məbləğ';
  end if;

  v_admin := public.fund_admin_user_id();
  if v_admin is null then
    return json_build_object('sent', false, 'already', false);
  end if;

  v_key := 'credit-interest:' || public.norm(v_holder) || ':'
        || ((now() at time zone 'Asia/Baku')::date)::text;

  insert into public.notifications (user_id, kind, title, body, dedupe_key)
  values (
    v_admin,
    'announcement',
    'Kredit təklifinə maraq',
    format('%s %s ₼ məbləğində kredit təklifi ilə maraqlanır.',
           btrim(v_holder), to_char(p_amount_azn, 'FM999999990')),
    v_key
  )
  on conflict (dedupe_key) do nothing
  returning true into v_inserted;
  v_inserted := coalesce(v_inserted, false);

  return json_build_object('sent', v_inserted, 'already', not v_inserted);
end; $function$;

CREATE OR REPLACE FUNCTION public.delete_bond_order(p_order_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_uid uuid := auth.uid(); r record;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode='42501'; end if;
  select * into r from public.bond_orders where id = p_order_id for update;
  if not found then raise exception 'Sifariş tapılmadı'; end if;
  if r.user_id <> v_uid and not public.is_fund_admin() then
    raise exception 'not your order' using errcode='42501';
  end if;
  if r.status not in ('filled','cancelled') then
    raise exception 'Yalnız tamamlanmış və ya ləğv edilmiş sifariş silinə bilər (status: %)', r.status;
  end if;
  update public.bond_orders set hidden = true where id = p_order_id;
  return json_build_object('ok', true);
end; $function$;

CREATE OR REPLACE FUNCTION public.delete_order(p_order_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_uid uuid := auth.uid(); r record;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode='42501'; end if;
  select * into r from public.orders where id = p_order_id;
  if not found then raise exception 'order not found'; end if;
  if r.user_id <> v_uid and not public.is_fund_admin() then
    raise exception 'not your order' using errcode='42501';
  end if;
  if r.status in ('open','partial') then
    raise exception 'cancel the order before deleting (status %)', r.status;
  end if;
  update public.orders set hidden = true where id = p_order_id;
  return json_build_object('ok', true);
end; $function$;

CREATE OR REPLACE FUNCTION public.delete_personal_debt(p_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_deleted uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  delete from public.personal_debts
   where id = p_id and user_id = v_uid
   returning id into v_deleted;
  if v_deleted is null then
    raise exception 'not found' using errcode = '42501';
  end if;
  delete from public.notifications
   where user_id = v_uid
     and kind = 'personal_debt'
     and dedupe_key = v_uid::text || ':pdebt:' || p_id::text;
  return json_build_object('ok', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.effective_units(p_holder text)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select
    coalesce((select ob.opening_units from public.opening_balances ob
              where public.norm(ob.holder_name) = public.norm(p_holder)), 0)
    + coalesce((select sum(t.units) from public.trades t
                where t.status='settled' and public.norm(t.buyer_name) = public.norm(p_holder)), 0)
    - coalesce((select sum(t.units) from public.trades t
                where t.status='settled' and public.norm(t.seller_name) = public.norm(p_holder)), 0)
$function$;

CREATE OR REPLACE FUNCTION public.external_committed_units()
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(sum(public.holder_committed_units(h.holder_name)), 0)
  from (
    select min(n.holder_name) as holder_name
    from (
      select nullif(btrim(coalesce(
               u.raw_user_meta_data ->> 'full_name',
               u.raw_user_meta_data ->> 'name',
               u.raw_user_meta_data ->> 'display_name', '')), '') as holder_name
      from public.external_users e
      join auth.users u on u.id = e.user_id
    ) n
    where n.holder_name is not null
    group by public.norm(n.holder_name)
  ) h
$function$;

CREATE OR REPLACE FUNCTION public.fund_admin_user_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select u.id
  from auth.users u, public.fund_config c
  where c.id = 1
    and public.norm(coalesce(
      u.raw_user_meta_data->>'full_name',
      u.raw_user_meta_data->>'name',
      u.raw_user_meta_data->>'display_name', '')) = public.norm(c.principal_name)
  order by u.created_at
  limit 1
$function$;

CREATE OR REPLACE FUNCTION public.fund_sell_capacity()
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_total numeric; v_cap_pct numeric; v_committed numeric;
begin
  select total_units, float_cap_pct into v_total, v_cap_pct from public.fund_config where id=1;
  if v_total is null or v_total <= 0 then return 0; end if;
  v_committed := public.committed_public_units();
  return greatest(0, v_total * v_cap_pct - v_committed);
end; $function$;

CREATE OR REPLACE FUNCTION public.get_minute_series(p_step_minutes integer, p_hours integer, p_holder text DEFAULT NULL::text)
 RETURNS TABLE(t timestamp with time zone, price numeric, fund numeric, holder_v numeric, holder_a numeric)
 LANGUAGE sql
 STABLE
AS $function$
  select
    s.minute_bucket as t,
    s.unit_price_azn as price,
    s.fund_total_azn as fund,
    hx.v as holder_v,
    hx.a as holder_a
  from (
    select max(minute_bucket) as minute_bucket
    from public.fund_minute_snapshots
    where minute_bucket >= now() - make_interval(hours => greatest(p_hours, 1))
    group by date_bin(
      make_interval(mins => greatest(p_step_minutes, 1)),
      minute_bucket,
      timestamptz 'epoch'
    )
  ) picks
  join public.fund_minute_snapshots s using (minute_bucket)
  left join lateral (
      select
        (h->>'v')::numeric + coalesce((h->>'a')::numeric, 0) as v,
        coalesce((h->>'a')::numeric, 0) as a
      from jsonb_array_elements(s.holders) h
      where p_holder is not null
        and lower(trim(h->>'n')) = lower(trim(p_holder))
      limit 1
    ) hx on true
  order by s.minute_bucket
$function$;

CREATE OR REPLACE FUNCTION public.holder_committed_units(p_holder text)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select
    public.effective_units(p_holder)
    + coalesce((select sum(t.units) from public.trades t
                where t.status = 'pending' and public.norm(t.buyer_name) = public.norm(p_holder)), 0)
    - coalesce((select sum(t.units) from public.trades t
                where t.status = 'pending' and public.norm(t.seller_name) = public.norm(p_holder)), 0)
    + coalesce((select sum(o.remaining_units) from public.orders o
                where o.side = 'buy' and o.status in ('open','partial') and o.hidden = false
                  and public.norm(o.holder_name) = public.norm(p_holder)), 0)
$function$;

CREATE OR REPLACE FUNCTION public.is_external_user()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select exists (
    select 1 from public.external_users e where e.user_id = auth.uid()
  )
$function$;

CREATE OR REPLACE FUNCTION public.is_fund_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select exists (
    select 1 from public.admin_users a where a.user_id = auth.uid()
  )
$function$;

CREATE OR REPLACE FUNCTION public.mark_notifications_read(p_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated' using errcode='42501'; end if;
  update public.notifications set read = true
   where user_id = v_uid and read = false
     and (p_ids is null or id = any(p_ids));
  return json_build_object('ok', true);
end; $function$;

CREATE OR REPLACE FUNCTION public.market_status()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select json_build_object(
    'unit_price', c.unit_price,
    'commission', c.commission,
    'satis', round(c.unit_price * (1 - c.commission), 4),
    'alis',  round(c.unit_price * (1 + c.commission), 4),
    'best_buy_order', (
      select max(price) from public.orders
       where side = 'buy' and status in ('open','partial')
         and remaining_units > 0 and hidden = false
    ),
    'best_sell_order', (
      select min(price) from public.orders
       where side = 'sell' and status in ('open','partial')
         and remaining_units > 0 and hidden = false
    ),
    'total_units', c.total_units,
    'float_cap_pct', c.float_cap_pct,
    'public_float_pct', case when c.total_units > 0
        then round(public.committed_public_units() / c.total_units, 6) else 0 end,
    'fund_sell_capacity', public.fund_sell_capacity(),
    'is_admin', public.is_fund_admin(),
    'is_external', public.is_external_user(),
    'external_cap_pct', c.external_cap_pct,
    'external_buy_capacity', public.my_external_buy_capacity(),
    'updated_at', c.updated_at
  ) from public.fund_config c where c.id=1
$function$;

CREATE OR REPLACE FUNCTION public.my_access()
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid   uuid := auth.uid();
  v_name  text;
  v_email text;
  v_reg   public.registrations%rowtype;
begin
  if v_uid is null then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  select nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), u.email::text
    into v_name, v_email
    from auth.users u where u.id = v_uid;
  select * into v_reg from public.registrations r where r.user_id = v_uid;
  return json_build_object(
    'status', case
      when v_name is not null then 'approved'
      when v_reg.user_id is not null then 'pending'
      else 'unregistered' end,
    'external', exists (select 1 from public.external_users e where e.user_id = v_uid),
    'email', v_email,
    'first_name', v_reg.first_name,
    'last_name', v_reg.last_name
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.my_available_to_sell()
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select public.available_to_sell(coalesce(
    auth.jwt() -> 'user_metadata' ->> 'full_name',
    auth.jwt() -> 'user_metadata' ->> 'name',
    auth.jwt() -> 'user_metadata' ->> 'display_name'))
$function$;

CREATE OR REPLACE FUNCTION public.my_external_buy_capacity()
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_total numeric;
  v_pct   numeric;
begin
  if not public.is_external_user() then
    return null;
  end if;
  select total_units, external_cap_pct into v_total, v_pct
    from public.fund_config where id = 1;
  if v_total is null or v_total <= 0 then
    return 0;
  end if;
  return greatest(0, v_total * v_pct - public.external_committed_units());
end;
$function$;

CREATE OR REPLACE FUNCTION public.norm(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  select lower(regexp_replace(translate(btrim(coalesce(p,'')), 'İIı', 'iii'), '\s+', ' ', 'g'))
$function$;

CREATE OR REPLACE FUNCTION public.order_book()
 RETURNS TABLE(side text, price numeric, units numeric, holder_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select side, price, remaining_units::numeric as units, holder_name
  from public.orders
  where status in ('open','partial') and remaining_units > 0 and hidden = false
  order by side, price desc, created_at;
$function$;

CREATE OR REPLACE FUNCTION public.pin_full_name()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_pinned text;
begin
  if session_user <> 'supabase_auth_admin' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    v_pinned := nullif(btrim(old.raw_user_meta_data ->> 'full_name'), '');
  end if;
  new.raw_user_meta_data :=
    (coalesce(new.raw_user_meta_data, '{}'::jsonb)
       - 'full_name' - 'name' - 'display_name')
    || case when v_pinned is null then '{}'::jsonb
            else jsonb_build_object('full_name', v_pinned) end;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.place_bond_order(p_series_id uuid, p_side text, p_units numeric, p_price numeric)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid          uuid := auth.uid();
  v_holder       text;
  v_principal    text;
  s              record;
  v_today        date := (now() at time zone 'Asia/Baku')::date;
  v_min_price    numeric;
  v_max_price    numeric;
  v_units        int;
  v_order_id     uuid;
  v_remaining    int;
  v_avail        int;
  v_fill         int;
  v_cap          int;
  v_fills        jsonb := '[]'::jsonb;
  r              record;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode='42501'; end if;
  v_holder := coalesce(
    auth.jwt() -> 'user_metadata' ->> 'full_name',
    auth.jwt() -> 'user_metadata' ->> 'name',
    auth.jwt() -> 'user_metadata' ->> 'display_name');
  if v_holder is null or btrim(v_holder) = '' then
    raise exception 'Hesabınızda ad göstərilməyib';
  end if;
  if p_side not in ('buy','sell') then raise exception 'Yanlış tərəf'; end if;
  if p_units is null or p_units <= 0 or p_units <> trunc(p_units) then
    raise exception 'İstiqraz sayı müsbət tam ədəd olmalıdır';
  end if;
  v_units := p_units::int;
  if p_price is null or p_price <= 0 then
    raise exception 'Qiymət müsbət olmalıdır';
  end if;

  -- Lock the series row: serializes primary-inventory math per series.
  select * into s from public.bond_series where id = p_series_id for update;
  if not found then raise exception 'İstiqraz seriyası tapılmadı'; end if;
  if s.status <> 'active' then
    raise exception 'Bu istiqraz seriyası aktiv deyil (status: %)', s.status;
  end if;
  if v_today >= s.maturity_date then
    raise exception 'İstiqrazın ödəmə tarixi çatıb — ticarət bağlıdır';
  end if;

  -- Sanity price bounds around the face value.
  v_min_price := round(s.face_value_azn * 0.1, 2);
  v_max_price := round(s.face_value_azn * 2, 2);
  if p_price < v_min_price or p_price > v_max_price then
    raise exception 'Qiymət % ₼ ilə % ₼ arasında olmalıdır', v_min_price, v_max_price;
  end if;

  select principal_name into v_principal from public.fund_config where id = 1;
  v_principal := coalesce(nullif(btrim(v_principal), ''), 'İSMAYIL SÜLEYMAN');

  if p_side = 'sell' then
    v_avail := public.bond_available_to_sell(p_series_id, v_holder);
    if v_units > v_avail then
      raise exception 'Satıla bilən istiqraz çatışmır: istənilən %, mövcud %', v_units, v_avail;
    end if;
  end if;

  insert into public.bond_orders (series_id, user_id, holder_name, side, units, remaining_units, price, status)
  values (p_series_id, v_uid, v_holder, p_side, v_units, v_units, p_price, 'open')
  returning id into v_order_id;
  v_remaining := v_units;

  if p_side = 'sell' then
    for r in
      select * from public.bond_orders
      where series_id = p_series_id and side = 'buy'
        and status in ('open','partial') and remaining_units > 0
        and hidden = false
        and price >= p_price and user_id <> v_uid
      order by price desc, created_at asc
      for update
    loop
      exit when v_remaining <= 0;
      v_fill := least(v_remaining, r.remaining_units);
      insert into public.bond_trades(series_id, buy_order_id, sell_order_id, buyer_user_id, seller_user_id,
        buyer_name, seller_name, units, price, counterparty_kind, status)
      values (p_series_id, r.id, v_order_id, r.user_id, v_uid, r.holder_name, v_holder, v_fill, r.price, 'p2p', 'pending');
      update public.bond_orders set remaining_units = remaining_units - v_fill,
        status = case when remaining_units - v_fill <= 0 then 'filled' else 'partial' end
      where id = r.id;
      v_remaining := v_remaining - v_fill;
      v_fills := v_fills || jsonb_build_object('kind','p2p','units',v_fill,'price',r.price,'counterparty',r.holder_name);
    end loop;

  else -- buy
    for r in
      select * from public.bond_orders
      where series_id = p_series_id and side = 'sell'
        and status in ('open','partial') and remaining_units > 0
        and hidden = false
        and price <= p_price and user_id <> v_uid
      order by price asc, created_at asc
      for update
    loop
      exit when v_remaining <= 0;
      v_fill := least(v_remaining, r.remaining_units);
      insert into public.bond_trades(series_id, buy_order_id, sell_order_id, buyer_user_id, seller_user_id,
        buyer_name, seller_name, units, price, counterparty_kind, status)
      values (p_series_id, v_order_id, r.id, v_uid, r.user_id, v_holder, r.holder_name, v_fill, r.price, 'p2p', 'pending');
      update public.bond_orders set remaining_units = remaining_units - v_fill,
        status = case when remaining_units - v_fill <= 0 then 'filled' else 'partial' end
      where id = r.id;
      v_remaining := v_remaining - v_fill;
      v_fills := v_fills || jsonb_build_object('kind','p2p','units',v_fill,'price',r.price,'counterparty',r.holder_name);
    end loop;

    -- Primary issue: the bank sells unissued inventory at issue_price.
    -- Open to every buyer — including the principal, at his own request.
    if v_remaining > 0 and p_price >= s.issue_price_azn then
      v_cap := public.bond_primary_available(p_series_id);
      if v_cap > 0 then
        v_fill := least(v_remaining, v_cap);
        insert into public.bond_trades(series_id, buy_order_id, sell_order_id, buyer_user_id, seller_user_id,
          buyer_name, seller_name, units, price, counterparty_kind, status)
        values (p_series_id, v_order_id, null, v_uid, null, v_holder, v_principal, v_fill, s.issue_price_azn, 'primary', 'pending');
        v_fills := v_fills || jsonb_build_object('kind','primary','units',v_fill,'price',s.issue_price_azn,'counterparty',s.name);
        v_remaining := v_remaining - v_fill;
      end if;
    end if;
  end if;

  update public.bond_orders set remaining_units = v_remaining,
    status = case when v_remaining <= 0 then 'filled'
                  when v_remaining < units then 'partial'
                  else 'open' end
  where id = v_order_id;

  return json_build_object('order_id', v_order_id, 'remaining', v_remaining, 'fills', v_fills);
end; $function$;

CREATE OR REPLACE FUNCTION public.place_order(p_side text, p_units numeric, p_price numeric)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid          uuid := auth.uid();
  v_holder       text;
  v_principal    text;
  v_unit_price   numeric;
  v_commission   numeric;
  v_satis        numeric;
  v_alis         numeric;
  v_max_sell     numeric;
  v_order_id     uuid;
  v_remaining    numeric;
  v_avail        numeric;
  v_fill         numeric;
  v_cap          numeric;
  v_ext_cap      numeric;
  v_ext_pct      numeric;
  v_is_principal boolean;
  v_fills        jsonb := '[]'::jsonb;
  r              record;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode='42501'; end if;
  v_holder := coalesce(
    auth.jwt() -> 'user_metadata' ->> 'full_name',
    auth.jwt() -> 'user_metadata' ->> 'name',
    auth.jwt() -> 'user_metadata' ->> 'display_name');
  if v_holder is null or btrim(v_holder) = '' then raise exception 'no holder name on account'; end if;
  if p_side not in ('buy','sell') then raise exception 'invalid side'; end if;
  if p_units is null or p_units <= 0 then raise exception 'units must be positive'; end if;
  if p_price is null or p_price <= 0 then raise exception 'price must be positive'; end if;
  -- NaN and Infinity sort above every number, so the two checks above
  -- let them through. No real order comes near 1e12.
  if p_units >= 1e12 or p_price >= 1e12 then
    raise exception 'Pay sayı və qiymət düzgün daxil edilməlidir.';
  end if;

  select principal_name, unit_price, commission, external_cap_pct
    into v_principal, v_unit_price, v_commission, v_ext_pct
  from public.fund_config where id = 1;
  if v_unit_price is null or v_unit_price <= 0 then
    raise exception 'fund not configured yet (admin sync required)';
  end if;
  v_satis := round(v_unit_price * (1 - v_commission), 4);
  v_alis  := round(v_unit_price * (1 + v_commission), 4);
  v_max_sell := round(v_alis * 1.5, 2);
  v_is_principal := public.norm(v_holder) = public.norm(v_principal);

  if p_side = 'sell' then
    if p_price < v_satis then
      raise exception 'sell price %.4f is below the Satış floor %.4f', p_price, v_satis;
    end if;
    -- Upper sanity cap: 1.5x the Fund offer.
    if p_price > v_max_sell then
      raise exception 'Satış qiyməti ən çox % ola bilər (Fonddan alış qiymətinin 1.5 misli).', v_max_sell;
    end if;
    v_avail := public.available_to_sell(v_holder);
    if p_units > v_avail then
      raise exception 'insufficient sellable units: requested %, available %', p_units, v_avail;
    end if;
  else
    -- A buy below the Fund buyback can never fill.
    if p_price < v_satis then
      raise exception 'Alış qiyməti ən az % olmalıdır — Fond payları bu qiymətə geri alır.', v_satis;
    end if;
    v_ext_cap := public.my_external_buy_capacity();
    if v_ext_cap is not null and p_units > v_ext_cap then
      raise exception '%', format(
        'Kənar üzvlərin ümumi limiti: payların %s%%-i (hamısı birlikdə). Hazırda ala biləcəyiniz maksimum: %s pay',
        round(v_ext_pct * 100, 2), round(v_ext_cap, 6));
    end if;
  end if;

  insert into public.orders (user_id, holder_name, side, units, remaining_units, price, status)
  values (v_uid, v_holder, p_side, p_units, p_units, p_price, 'open')
  returning id into v_order_id;
  v_remaining := p_units;

  if p_side = 'sell' then
    for r in
      select * from public.orders
      where side='buy' and status in ('open','partial') and remaining_units > 0
        and hidden = false
        and price >= p_price and user_id <> v_uid
      order by price desc, created_at asc
      for update
    loop
      exit when v_remaining <= 0;
      v_fill := least(v_remaining, r.remaining_units);
      insert into public.trades(buy_order_id, sell_order_id, buyer_user_id, seller_user_id,
        buyer_name, seller_name, units, price, counterparty_kind, status)
      values (r.id, v_order_id, r.user_id, v_uid, r.holder_name, v_holder, v_fill, r.price, 'p2p', 'pending');
      update public.orders set remaining_units = remaining_units - v_fill,
        status = case when remaining_units - v_fill <= 0 then 'filled' else 'partial' end
      where id = r.id;
      v_remaining := v_remaining - v_fill;
      v_fills := v_fills || jsonb_build_object('kind','p2p','units',v_fill,'price',r.price,'counterparty',r.holder_name);
    end loop;

    if v_remaining > 0 and p_price <= v_satis and not v_is_principal then
      insert into public.trades(buy_order_id, sell_order_id, buyer_user_id, seller_user_id,
        buyer_name, seller_name, units, price, counterparty_kind, status)
      values (null, v_order_id, null, v_uid, v_principal, v_holder, v_remaining, v_satis, 'fund_buy', 'pending');
      v_fills := v_fills || jsonb_build_object('kind','fund_buy','units',v_remaining,'price',v_satis,'counterparty',v_principal);
      v_remaining := 0;
    end if;

  else
    for r in
      select * from public.orders
      where side='sell' and status in ('open','partial') and remaining_units > 0
        and hidden = false
        and price <= p_price and user_id <> v_uid
      order by price asc, created_at asc
      for update
    loop
      exit when v_remaining <= 0;
      v_fill := least(v_remaining, r.remaining_units);
      insert into public.trades(buy_order_id, sell_order_id, buyer_user_id, seller_user_id,
        buyer_name, seller_name, units, price, counterparty_kind, status)
      values (v_order_id, r.id, v_uid, r.user_id, v_holder, r.holder_name, v_fill, r.price, 'p2p', 'pending');
      update public.orders set remaining_units = remaining_units - v_fill,
        status = case when remaining_units - v_fill <= 0 then 'filled' else 'partial' end
      where id = r.id;
      v_remaining := v_remaining - v_fill;
      v_fills := v_fills || jsonb_build_object('kind','p2p','units',v_fill,'price',r.price,'counterparty',r.holder_name);
    end loop;

    if v_remaining > 0 and p_price >= v_alis and not v_is_principal then
      v_cap := public.fund_sell_capacity();
      if v_cap > 0 then
        v_fill := least(v_remaining, v_cap);
        insert into public.trades(buy_order_id, sell_order_id, buyer_user_id, seller_user_id,
          buyer_name, seller_name, units, price, counterparty_kind, status)
        values (v_order_id, null, v_uid, null, v_holder, v_principal, v_fill, v_alis, 'fund_sell', 'pending');
        v_fills := v_fills || jsonb_build_object('kind','fund_sell','units',v_fill,'price',v_alis,'counterparty',v_principal);
        v_remaining := v_remaining - v_fill;
      end if;
    end if;
  end if;

  update public.orders set remaining_units = v_remaining,
    status = case when v_remaining <= 0 then 'filled'
                  when v_remaining < units then 'partial'
                  else 'open' end
  where id = v_order_id;

  return json_build_object('order_id', v_order_id, 'remaining', v_remaining,
    'fills', v_fills, 'satis', v_satis, 'alis', v_alis);
end; $function$;

CREATE OR REPLACE FUNCTION public.record_bank_daily_snapshot(p_secret text, p_deposits_azn numeric, p_loans_azn numeric, p_asset_reserve_azn numeric DEFAULT 0)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_expected text;
  v_day date;
  v_bond numeric;
  v_interest numeric;
  v_rewards numeric;
  v_inserted boolean;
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

  return json_build_object('recorded', v_inserted, 'snapshot_date', v_day);
end;
$function$;

CREATE OR REPLACE FUNCTION public.record_bond_payment(p_series_id uuid, p_kind text, p_due_date date)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  s           record;
  h           record;
  v_user      uuid;
  v_amount    numeric;
  v_total     numeric := 0;
  v_count     int := 0;
  v_pending   int;
  v_unread    int;
  v_subs      jsonb;
  v_recipients jsonb := '[]'::jsonb;
  v_title     text;
  v_body      text;
begin
  if not public.is_fund_admin() then raise exception 'not authorized' using errcode='42501'; end if;
  if p_kind not in ('coupon','principal') then raise exception 'Yanlış ödəniş növü'; end if;
  if p_due_date is null then raise exception 'Ödəniş tarixi tələb olunur'; end if;

  select * into s from public.bond_series where id = p_series_id for update;
  if not found then raise exception 'Seriya tapılmadı'; end if;
  if s.status = 'cancelled' then
    raise exception 'Ləğv edilmiş seriya üzrə ödəniş qeydə alına bilməz';
  end if;

  if p_kind = 'principal' then
    if s.status = 'matured' then
      raise exception 'Nominal artıq qeyd edilib — seriya bağlanıb';
    end if;
    select count(*) into v_pending from public.bond_trades
    where series_id = p_series_id and status = 'pending';
    if v_pending > 0 then
      raise exception 'Gözləyən əqd var (%) — əvvəlcə təsdiqləyin və ya rədd edin', v_pending;
    end if;
    -- A bond has exactly one principal due date; ignore whatever came in.
    p_due_date := s.maturity_date;
  else
    -- Coupons must land exactly on the schedule (same arithmetic as
    -- bond_market_status), so retries collapse onto the canonical date
    -- and hit the unique index instead of double-recording.
    if p_due_date > s.maturity_date or not exists (
      select 1 from generate_series(1, 240) as g(g)
      where (s.issue_date + make_interval(months => g.g * s.coupon_period_months))::date = p_due_date
    ) then
      raise exception 'Tarix kupon qrafikinə uyğun deyil (buraxılış: %, dövr: % ay)',
        s.issue_date, s.coupon_period_months;
    end if;
  end if;

  for h in
    select t.buyer_name as holder_name,
           public.bond_effective_units(p_series_id, t.buyer_name) as units
    from (select distinct buyer_name from public.bond_trades
          where series_id = p_series_id and status = 'settled') t
  loop
    if h.units is null or h.units <= 0 then continue; end if;

    if p_kind = 'coupon' then
      v_amount := round(h.units * s.face_value_azn * (s.coupon_rate_pct / 100.0)
                        * (s.coupon_period_months / 12.0), 2);
    else
      v_amount := round(h.units * s.face_value_azn, 2);
    end if;

    -- Idempotent: the unique index skips holders already recorded for this due date.
    -- user_id resolves from the settled trade history first (survives display-name
    -- edits); the live auth.users name match is only a fallback.
    insert into public.bond_payments
      (series_id, payment_kind, due_date, holder_name, user_id, units, amount_azn, recorded_by)
    select p_series_id, p_kind, p_due_date, h.holder_name,
           coalesce(
             (select t2.buyer_user_id from public.bond_trades t2
              where t2.series_id = p_series_id and t2.status = 'settled'
                and t2.buyer_user_id is not null
                and public.norm(t2.buyer_name) = public.norm(h.holder_name)
              order by t2.created_at desc limit 1),
             (select u.id from auth.users u
              where public.norm(coalesce(
                u.raw_user_meta_data->>'full_name',
                u.raw_user_meta_data->>'name',
                u.raw_user_meta_data->>'display_name', '')) = public.norm(h.holder_name)
              order by u.created_at limit 1)),
           h.units, v_amount, auth.uid()
    on conflict (series_id, payment_kind, due_date, public.norm(holder_name)) do nothing
    returning user_id into v_user;

    if not found then continue; end if; -- already recorded earlier

    v_count := v_count + 1;
    v_total := v_total + v_amount;

    if v_user is not null then
      if p_kind = 'coupon' then
        v_title := 'Kupon ödənişi';
        v_body  := format('%s: %s istiqraz üzrə %s ₼ kupon ödənişiniz edildi.',
                          s.name, h.units, to_char(v_amount, 'FM999999990.00'));
      else
        v_title := 'İstiqraz ödənişi';
        v_body  := format('%s: %s istiqrazın nominal dəyəri (%s ₼) ödənildi.',
                          s.name, h.units, to_char(v_amount, 'FM999999990.00'));
      end if;

      insert into public.notifications (user_id, kind, title, body)
      values (v_user, 'announcement', v_title, v_body);

      select count(*) into v_unread from public.notifications
      where user_id = v_user and read = false and created_at >= now() - interval '3 days';

      select coalesce(jsonb_agg(jsonb_build_object(
        'endpoint', ps.endpoint, 'p256dh', ps.p256dh, 'auth', ps.auth)), '[]'::jsonb)
      into v_subs
      from public.push_subscriptions ps where ps.user_id = v_user;

      v_recipients := v_recipients || jsonb_build_object(
        'holder_name', h.holder_name, 'user_id', v_user, 'units', h.units,
        'amount_azn', v_amount, 'title', v_title, 'body', v_body,
        'unread', v_unread, 'subs', v_subs);
    end if;
  end loop;

  -- Recording the principal repayment retires the series: a series that never
  -- had a settled holder should be cancelled, not "paid off"; open orders are
  -- swept so the book cannot show live-looking rows on a matured series.
  if p_kind = 'principal' then
    if v_count = 0 then
      raise exception 'Bu seriyada təsdiqlənmiş sahib yoxdur — ödəniş əvəzinə seriyanı ləğv edin';
    end if;
    update public.bond_orders set status='cancelled', remaining_units=0
    where series_id = p_series_id and status in ('open','partial');
    update public.bond_series set status = 'matured' where id = p_series_id;
  end if;

  return json_build_object('ok', true, 'series', s.name, 'kind', p_kind,
    'due_date', p_due_date, 'count', v_count, 'total_azn', v_total,
    'recipients', v_recipients);
end; $function$;

CREATE OR REPLACE FUNCTION public.record_extended_snapshot(p_mode text, p_change_pct numeric)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_bucket timestamptz;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode='42501'; end if;
  if p_mode not in ('pre','post','overnight','regular') then raise exception 'invalid mode'; end if;
  if p_change_pct is null or p_change_pct < -1 or p_change_pct > 1 then
    raise exception 'invalid change_pct';
  end if;

  -- Floor to the minute; first write in a bucket wins.
  v_bucket := date_trunc('minute', now());
  insert into public.extended_hours_history (bucket_start, mode, change_pct)
  values (v_bucket, p_mode, p_change_pct)
  on conflict (bucket_start) do nothing;

  -- Keep a rolling week; cheap enough to do inline.
  delete from public.extended_hours_history
  where bucket_start < now() - interval '7 days';

  return json_build_object('ok', true, 'bucket', v_bucket);
end; $function$;

CREATE OR REPLACE FUNCTION public.record_minute_snapshot(p_secret text, p_unit_price_azn numeric, p_fund_total_azn numeric, p_delta_azn numeric DEFAULT 0, p_mode text DEFAULT NULL::text, p_holders jsonb DEFAULT '[]'::jsonb)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_expected text;
  v_inserted boolean := false;
begin
  select decrypted_secret into v_expected
  from vault.decrypted_secrets where name = 'minute-cron-bearer';
  if v_expected is null or p_secret is distinct from v_expected then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  if p_unit_price_azn is null or p_unit_price_azn < 0
     or p_fund_total_azn is null then
    raise exception 'invalid snapshot values';
  end if;

  insert into public.fund_minute_snapshots
    (minute_bucket, unit_price_azn, fund_total_azn, delta_azn, mode, holders)
  values
    (date_trunc('minute', now()), p_unit_price_azn, p_fund_total_azn,
     coalesce(p_delta_azn, 0), p_mode, coalesce(p_holders, '[]'::jsonb))
  on conflict (minute_bucket) do nothing;
  v_inserted := found;

  delete from public.fund_minute_snapshots
   where taken_at < now() - interval '45 days';

  return json_build_object('recorded', v_inserted,
    'minute', date_trunc('minute', now()));
end; $function$;

CREATE OR REPLACE FUNCTION public.record_momentum_week(p_rows jsonb)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_week  date;
  v_count int;
begin
  -- Admin-only: this row set steers a week of buy advice.
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'p_rows must be a json array';
  end if;
  if jsonb_array_length(p_rows) < 3 or jsonb_array_length(p_rows) > 200 then
    raise exception 'implausible row count';
  end if;

  v_week := (date_trunc('week', (now() at time zone 'Asia/Baku')))::date;

  insert into public.momentum_week_history
    (week_start, symbol, score, rank, close_call,
     above_200, beats_spy, ret_13w, ret_4w)
  select
    v_week,
    upper(btrim(r->>'symbol')),
    least(100, greatest(0, (r->>'score')::numeric)),
    greatest(1, (r->>'rank')::int),
    coalesce((r->>'closeCall')::boolean, false),
    (r->>'above200')::boolean,
    (r->>'beatsSpy')::boolean,
    (r->>'ret13w')::numeric,
    (r->>'ret4w')::numeric
  from jsonb_array_elements(p_rows) as r
  where btrim(coalesce(r->>'symbol', '')) <> ''
  on conflict (week_start, symbol) do nothing;

  get diagnostics v_count = row_count;

  return json_build_object('ok', true, 'week', v_week, 'inserted', v_count);
end; $function$;

CREATE OR REPLACE FUNCTION public.record_momentum_week_cron(p_rows jsonb, p_secret text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_secret text;
  v_week   date;
  v_count  int;
begin
  select value into v_secret
    from private.app_secrets
   where name = 'payment_reminder_secret';

  if v_secret is null or p_secret is null or p_secret <> v_secret then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'p_rows must be a json array';
  end if;
  if jsonb_array_length(p_rows) < 3 or jsonb_array_length(p_rows) > 200 then
    raise exception 'implausible row count';
  end if;

  v_week := (date_trunc('week', (now() at time zone 'Asia/Baku')))::date;

  insert into public.momentum_week_history
    (week_start, symbol, score, rank, close_call,
     above_200, beats_spy, ret_13w, ret_4w)
  select
    v_week,
    upper(btrim(r->>'symbol')),
    least(100, greatest(0, (r->>'score')::numeric)),
    greatest(1, (r->>'rank')::int),
    coalesce((r->>'closeCall')::boolean, false),
    (r->>'above200')::boolean,
    (r->>'beatsSpy')::boolean,
    (r->>'ret13w')::numeric,
    (r->>'ret4w')::numeric
  from jsonb_array_elements(p_rows) as r
  where btrim(coalesce(r->>'symbol', '')) <> ''
  on conflict (week_start, symbol) do nothing;

  get diagnostics v_count = row_count;

  return json_build_object('ok', true, 'week', v_week, 'inserted', v_count);
end; $function$;

CREATE OR REPLACE FUNCTION public.record_price_cron(p_price numeric, p_label text, p_secret text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_secret text;
  v_day    date;
  v_label  text;
begin
  select value into v_secret
    from private.app_secrets
   where name = 'payment_reminder_secret';

  if v_secret is null or p_secret is null or p_secret <> v_secret then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  -- A blank Sheet cell parses to 0, and a 0 row would turn every day
  -- change into -100 %. NaN and Infinity sort above every number in
  -- Postgres, so the upper bound rejects them too.
  if p_price is null or not (p_price > 0 and p_price < 1000000) then
    raise exception 'implausible unit price: %', p_price using errcode = '22023';
  end if;

  -- The label comes from the app (Node's en-GB short date, e.g.
  -- "27 Nov 26" / "01 Sept 26"). Postgres to_char would print "Sep" and
  -- break the series' format.
  v_label := btrim(coalesce(p_label, ''));
  if v_label = '' or length(v_label) > 32 then
    raise exception 'bad label' using errcode = '22023';
  end if;

  v_day := (now() at time zone 'Asia/Baku')::date;

  insert into public.price_history (label, price, recorded_at)
  values (v_label, p_price, v_day)
  on conflict (recorded_at) do update
     set label = excluded.label,
         price = excluded.price;

  return json_build_object(
    'ok', true,
    'recorded_at', v_day,
    'label', v_label,
    'price', p_price
  );
end; $function$;

CREATE OR REPLACE FUNCTION public.record_session_minute(p_secret text, p_mode text, p_change_pct numeric)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_expected text;
  v_bucket timestamptz := date_trunc('minute', now());
  v_inserted boolean := false;
begin
  select decrypted_secret into v_expected
  from vault.decrypted_secrets where name = 'minute-cron-bearer';
  if v_expected is null or p_secret is distinct from v_expected then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  if p_mode not in ('pre','post','overnight','regular') then raise exception 'invalid mode'; end if;
  if p_change_pct is null or p_change_pct < -1 or p_change_pct > 1 then
    raise exception 'invalid change_pct';
  end if;

  insert into public.extended_hours_history (bucket_start, mode, change_pct)
  values (v_bucket, p_mode, p_change_pct)
  on conflict (bucket_start) do nothing;
  v_inserted := found;

  delete from public.extended_hours_history
  where bucket_start < now() - interval '7 days';

  return json_build_object('recorded', v_inserted, 'bucket', v_bucket);
end; $function$;

CREATE OR REPLACE FUNCTION public.refresh_fund_price(p_unit_price numeric, p_secret text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_secret text;
begin
  select value into v_secret
    from private.app_secrets
   where name = 'market_refresh_secret';

  if v_secret is null or p_secret is null or p_secret <> v_secret then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  if p_unit_price is null or p_unit_price <= 0 then
    raise exception 'unit price must be positive';
  end if;

  update public.fund_config
     set unit_price = p_unit_price,
         updated_at = now()
   where id = 1;
end;
$function$;

CREATE OR REPLACE FUNCTION public.reject_bond_trade(p_trade_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_uid uuid := auth.uid(); t record;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode='42501'; end if;
  select * into t from public.bond_trades where id = p_trade_id for update;
  if not found then raise exception 'Əqd tapılmadı'; end if;
  if not (public.is_fund_admin() or t.buyer_user_id = v_uid or t.seller_user_id = v_uid) then
    raise exception 'not authorized' using errcode='42501';
  end if;
  if t.status <> 'pending' then raise exception 'Əqd gözləmədə deyil (status: %)', t.status; end if;

  update public.bond_trades set status='cancelled' where id = p_trade_id;

  -- Return the units to the live originating orders (never hidden ones).
  if t.buy_order_id is not null then
    update public.bond_orders set remaining_units = remaining_units + t.units,
      status = case when remaining_units + t.units >= units then 'open' else 'partial' end
    where id = t.buy_order_id and status in ('open','partial','filled') and hidden = false;
  end if;
  if t.sell_order_id is not null then
    update public.bond_orders set remaining_units = remaining_units + t.units,
      status = case when remaining_units + t.units >= units then 'open' else 'partial' end
    where id = t.sell_order_id and status in ('open','partial','filled') and hidden = false;
  end if;

  return json_build_object('ok', true);
end; $function$;

CREATE OR REPLACE FUNCTION public.reject_trade(p_trade_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_uid uuid := auth.uid(); t record;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode='42501'; end if;
  select * into t from public.trades where id = p_trade_id for update;
  if not found then raise exception 'trade not found'; end if;
  if not (public.is_fund_admin() or t.buyer_user_id = v_uid or t.seller_user_id = v_uid) then
    raise exception 'not authorized' using errcode='42501';
  end if;
  if t.status <> 'pending' then raise exception 'trade is not pending (status %)', t.status; end if;

  update public.trades set status='cancelled' where id = p_trade_id;

  if t.buy_order_id is not null then
    update public.orders set remaining_units = remaining_units + t.units,
      status = case when remaining_units + t.units >= units then 'open' else 'partial' end
    where id = t.buy_order_id and status in ('open','partial','filled') and hidden = false;
  end if;
  if t.sell_order_id is not null then
    update public.orders set remaining_units = remaining_units + t.units,
      status = case when remaining_units + t.units >= units then 'open' else 'partial' end
    where id = t.sell_order_id and status in ('open','partial','filled') and hidden = false;
  end if;

  return json_build_object('ok', true);
end; $function$;

CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.save_personal_debt(p_title text, p_due_date date, p_amount_azn numeric DEFAULT NULL::numeric, p_note text DEFAULT NULL::text, p_remind_days integer DEFAULT 3, p_recurring boolean DEFAULT false, p_installments integer DEFAULT NULL::integer, p_id uuid DEFAULT NULL::uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_open int;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if p_installments is not null and p_amount_azn is null then
    raise exception 'installment plan requires an amount';
  end if;

  if p_id is null then
    select count(*) into v_open
      from public.personal_debts
     where user_id = v_uid and paid_at is null;
    if v_open >= 50 then
      raise exception 'too many open debts';
    end if;
    insert into public.personal_debts
      (user_id, title, amount_azn, due_date, note, remind_days_before,
       recurring_monthly, installments_total)
    values
      (v_uid, btrim(p_title), p_amount_azn, p_due_date,
       nullif(btrim(coalesce(p_note, '')), ''),
       coalesce(p_remind_days, 3),
       case when p_installments is not null then false
            else coalesce(p_recurring, false) end,
       p_installments)
    returning id into v_id;
  else
    update public.personal_debts
       set title = btrim(p_title),
           amount_azn = p_amount_azn,
           due_date = p_due_date,
           note = nullif(btrim(coalesce(p_note, '')), ''),
           remind_days_before = coalesce(p_remind_days, 3),
           recurring_monthly = case when p_installments is not null then false
                                    else coalesce(p_recurring, false) end,
           installments_total = p_installments
     where id = p_id and user_id = v_uid
     returning id into v_id;
    if v_id is null then
      raise exception 'not found' using errcode = '42501';
    end if;
  end if;

  return json_build_object('ok', true, 'id', v_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_personal_debt_paid(p_id uuid, p_paid boolean DEFAULT true)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_row public.personal_debts%rowtype;
  v_today date := (now() at time zone 'Asia/Baku')::date;
  v_due date;
  v_paid int;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select * into v_row
    from public.personal_debts
   where id = p_id and user_id = v_uid;
  if v_row.id is null then
    raise exception 'not found' using errcode = '42501';
  end if;

  if p_paid and v_row.installments_total is not null then
    v_paid := v_row.installments_paid + 1;
    if v_paid >= v_row.installments_total then
      update public.personal_debts
         set installments_paid = v_paid, paid_at = now()
       where id = p_id;
    else
      update public.personal_debts
         set installments_paid = v_paid,
             due_date = (v_row.due_date + interval '1 month')::date,
             paid_at = null
       where id = p_id;
    end if;
  elsif p_paid and v_row.recurring_monthly then
    v_due := v_row.due_date;
    loop
      v_due := (v_due + interval '1 month')::date;
      exit when v_due > v_today;
    end loop;
    update public.personal_debts
       set due_date = v_due, paid_at = null
     where id = p_id;
  else
    update public.personal_debts
       set paid_at = case when p_paid then now() else null end
     where id = p_id;
  end if;

  delete from public.notifications
   where user_id = v_uid
     and kind = 'personal_debt'
     and dedupe_key = v_uid::text || ':pdebt:' || p_id::text;

  return json_build_object('ok', true);
end;
$function$;

CREATE OR REPLACE FUNCTION public.submit_registration(p_first_name text, p_last_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid   uuid := auth.uid();
  v_first text := regexp_replace(btrim(coalesce(p_first_name, '')), '\s+', ' ', 'g');
  v_last  text := regexp_replace(btrim(coalesce(p_last_name,  '')), '\s+', ' ', 'g');
  v_email text;
  v_admin uuid;
  v_new   boolean;
begin
  if v_uid is null then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if v_first = '' or v_last = '' then
    raise exception 'Ad və soyad boş ola bilməz';
  end if;
  if length(v_first) > 60 or length(v_last) > 60 then
    raise exception 'Ad və ya soyad çox uzundur';
  end if;
  select u.email::text into v_email from auth.users u
   where u.id = v_uid
     and nullif(btrim(u.raw_user_meta_data ->> 'full_name'), '') is null;
  if not found then
    raise exception 'Bu giriş artıq təsdiqlənib';
  end if;
  v_new := not exists (select 1 from public.registrations r where r.user_id = v_uid);
  insert into public.registrations (user_id, email, first_name, last_name)
  values (v_uid, v_email, v_first, v_last)
  on conflict (user_id) do update
     set first_name   = excluded.first_name,
         last_name    = excluded.last_name,
         email        = excluded.email,
         requested_at = now();
  v_admin := public.fund_admin_user_id();
  if v_admin is not null then
    insert into public.notifications (user_id, kind, title, body, dedupe_key)
    values (
      v_admin,
      'announcement',
      'Yeni qeydiyyat sorğusu',
      format('%s %s (%s) giriş üçün təsdiq gözləyir.', v_first, v_last, coalesce(v_email, '—')),
      'registration:' || v_uid::text
    )
    on conflict (dedupe_key) do nothing;
  end if;
  return v_new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.sync_fund_state(p_payload jsonb)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_count int;
begin
  if not public.is_fund_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  update public.fund_config set
    principal_name = coalesce(p_payload->>'principal_name', principal_name),
    total_units    = coalesce((p_payload->>'total_units')::numeric, total_units),
    unit_price     = coalesce((p_payload->>'unit_price')::numeric, unit_price),
    commission     = coalesce((p_payload->>'commission')::numeric, commission),
    float_cap_pct  = coalesce((p_payload->>'float_cap_pct')::numeric, float_cap_pct),
    updated_at     = now()
  where id = 1;

  if p_payload ? 'opening_balances' then
    insert into public.opening_balances (holder_name, opening_units, synced_at)
    select x.holder_name, x.opening_units, now()
    from jsonb_to_recordset(p_payload->'opening_balances') as x(holder_name text, opening_units numeric)
    where x.holder_name is not null
    on conflict (holder_name) do update
      set opening_units = excluded.opening_units, synced_at = now();
  end if;

  select count(*) into v_count from public.opening_balances;
  return json_build_object('ok', true, 'holders', v_count);
end; $function$;

CREATE OR REPLACE FUNCTION public.sync_payment_notifications(p_name text, p_items jsonb, p_secret text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_secret   text;
  v_uid      uuid;
  v_keys     text[];
  v_item     jsonb;
  v_inserted boolean;
  v_new      text[] := '{}';
  v_deleted  int;
  v_subs     jsonb := '[]'::jsonb;
  v_unread   int := 0;
begin
  select value into v_secret
    from private.app_secrets where name = 'payment_reminder_secret';
  if v_secret is null or p_secret is null or p_secret <> v_secret then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  select u.id into v_uid
    from auth.users u
   where public.norm(coalesce(
           u.raw_user_meta_data ->> 'full_name',
           u.raw_user_meta_data ->> 'name',
           u.raw_user_meta_data ->> 'display_name', '')) = public.norm(p_name)
   order by u.created_at limit 1;
  if v_uid is null then
    return jsonb_build_object('linked', false, 'active', 0, 'deleted', 0,
      'new', '[]'::jsonb, 'unread', 0, 'subs', '[]'::jsonb);
  end if;

  select coalesce(array_agg(v_uid::text || ':' || (it ->> 'k')), array[]::text[])
    into v_keys
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) as it;

  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb))
  loop
    insert into public.notifications (user_id, kind, title, body, dedupe_key, read, created_at)
    values (v_uid, 'payment_due', v_item ->> 'title', v_item ->> 'body',
            v_uid::text || ':' || (v_item ->> 'k'), false, now())
    on conflict (dedupe_key) do update
      set title = excluded.title, body = excluded.body, read = false, created_at = now()
    returning (xmax = 0) into v_inserted;
    if v_inserted then v_new := array_append(v_new, v_item ->> 'k'); end if;
  end loop;

  with del as (
    delete from public.notifications
     where user_id = v_uid and kind = 'payment_due' and not (dedupe_key = any(v_keys))
     returning 1
  )
  select count(*) into v_deleted from del;

  if array_length(v_new, 1) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object(
             'endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)), '[]'::jsonb)
      into v_subs
      from public.push_subscriptions where user_id = v_uid;
    select count(*) into v_unread
      from public.notifications
     where user_id = v_uid and read = false and created_at >= now() - interval '3 days';
  end if;

  return jsonb_build_object(
    'linked', true,
    'active', coalesce(array_length(v_keys, 1), 0),
    'deleted', v_deleted,
    'new', to_jsonb(coalesce(v_new, '{}')),
    'unread', v_unread,
    'subs', v_subs
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.sync_personal_debt_reminders(p_secret text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_secret text;
  v_today date := (now() at time zone 'Asia/Baku')::date;
  v_keys text[] := array[]::text[];
  v_active int := 0;
  v_deleted int;
  v_pushes jsonb := '[]'::jsonb;
  r record;
  v_body text;
  v_days int;
  v_inserted boolean;
  v_subs jsonb;
  v_unread int;
begin
  select value into v_secret
    from private.app_secrets
   where name = 'payment_reminder_secret';
  if v_secret is null or p_secret is null or p_secret <> v_secret then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  for r in
    select d.id, d.user_id, d.title, d.amount_azn, d.due_date,
           d.installments_total, d.installments_paid
      from public.personal_debts d
     where d.paid_at is null
       and v_today >= d.due_date - d.remind_days_before
     order by d.user_id, d.due_date
  loop
    v_days := r.due_date - v_today;
    v_body := '«' || r.title || '»'
      || case when r.amount_azn is not null
           then ' — ' || trim(trailing '.' from to_char(r.amount_azn, 'FM999999990.99')) || ' ₼' else '' end
      || case when r.installments_total is not null
           then ' · taksit ' || (r.installments_paid + 1) || '/' || r.installments_total else '' end
      || ' · son tarix ' || to_char(r.due_date, 'DD.MM.YYYY')
      || ' · ' || case
           when v_days > 0 then v_days || ' gün qalıb'
           when v_days = 0 then 'bu gün'
           else (-v_days) || ' gün gecikib'
         end;

    insert into public.notifications (user_id, kind, title, body, dedupe_key, read, created_at)
    values (r.user_id, 'personal_debt', 'Borc xatırlatması', v_body,
            r.user_id::text || ':pdebt:' || r.id::text, false, now())
    on conflict (dedupe_key) do update
      set title = excluded.title,
          body = excluded.body,
          read = false,
          created_at = now()
    returning (xmax = 0) into v_inserted;

    v_keys := v_keys || (r.user_id::text || ':pdebt:' || r.id::text);
    v_active := v_active + 1;

    if v_inserted then
      select coalesce(jsonb_agg(jsonb_build_object(
               'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
        into v_subs
        from public.push_subscriptions s
       where s.user_id = r.user_id;
      if jsonb_array_length(v_subs) > 0 then
        select count(*) into v_unread
          from public.notifications
         where user_id = r.user_id and read = false;
        v_pushes := v_pushes || jsonb_build_object(
          'subs', v_subs,
          'title', 'Borc xatırlatması',
          'body', v_body,
          'unread', v_unread);
      end if;
    end if;
  end loop;

  with del as (
    delete from public.notifications
     where kind = 'personal_debt'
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
$function$;

CREATE OR REPLACE FUNCTION public.tg_bond_trade_notify_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_admin  uuid := public.fund_admin_user_id();
  v_series text;
  v_price  text := to_char(NEW.price, 'FM999990.00');
begin
  select name into v_series from public.bond_series where id = NEW.series_id;

  if NEW.buyer_user_id is not null then
    insert into public.notifications(user_id, kind, trade_id, title, body)
    values (NEW.buyer_user_id, 'match', NEW.id, 'İstiqraz sifarişiniz uyğunlaşdı',
      format('Aldınız %s istiqraz (%s), %s ₼. İsmayıl ilə hesablaşma gözlənilir.', NEW.units, v_series, v_price));
  end if;
  if NEW.seller_user_id is not null then
    insert into public.notifications(user_id, kind, trade_id, title, body)
    values (NEW.seller_user_id, 'match', NEW.id, 'İstiqraz sifarişiniz uyğunlaşdı',
      format('Satdınız %s istiqraz (%s), %s ₼. İsmayıl ilə hesablaşma gözlənilir.', NEW.units, v_series, v_price));
  end if;
  if v_admin is not null
     and v_admin is distinct from NEW.buyer_user_id
     and v_admin is distinct from NEW.seller_user_id then
    insert into public.notifications(user_id, kind, trade_id, title, body)
    values (v_admin, 'match', NEW.id, 'Yeni istiqraz uyğunlaşması — təsdiq gözlənilir',
      format('%s → %s: %s istiqraz (%s), %s ₼.', NEW.seller_name, NEW.buyer_name, NEW.units, v_series, v_price));
  end if;
  return NEW;
end; $function$;

CREATE OR REPLACE FUNCTION public.tg_bond_trade_notify_settle()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_series text;
  v_price  text := to_char(NEW.price, 'FM999990.00');
begin
  if NEW.status = 'settled' and OLD.status is distinct from 'settled' then
    select name into v_series from public.bond_series where id = NEW.series_id;
    if NEW.buyer_user_id is not null then
      insert into public.notifications(user_id, kind, trade_id, title, body)
      values (NEW.buyer_user_id, 'settled', NEW.id, 'İstiqraz sifarişi tamamlandı',
        format('Alış tamamlandı: %s istiqraz (%s), %s ₼.', NEW.units, v_series, v_price));
    end if;
    if NEW.seller_user_id is not null then
      insert into public.notifications(user_id, kind, trade_id, title, body)
      values (NEW.seller_user_id, 'settled', NEW.id, 'İstiqraz sifarişi tamamlandı',
        format('Satış tamamlandı: %s istiqraz (%s), %s ₼.', NEW.units, v_series, v_price));
    end if;
  end if;
  return NEW;
end; $function$;

CREATE OR REPLACE FUNCTION public.tg_trade_notify_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_admin uuid := public.fund_admin_user_id();
  v_price text := to_char(NEW.price, 'FM999990.00');
  v_units text := to_char(NEW.units, 'FM999999990.######');
begin
  if NEW.buyer_user_id is not null then
    insert into public.notifications(user_id, kind, trade_id, title, body)
    values (NEW.buyer_user_id, 'match', NEW.id, 'Sifarişiniz uyğunlaşdı',
      format('Aldınız %s pay, %s ₼. İsmayıl ilə hesablaşma gözlənilir.', v_units, v_price));
  end if;
  if NEW.seller_user_id is not null then
    insert into public.notifications(user_id, kind, trade_id, title, body)
    values (NEW.seller_user_id, 'match', NEW.id, 'Sifarişiniz uyğunlaşdı',
      format('Satdınız %s pay, %s ₼. İsmayıl ilə hesablaşma gözlənilir.', v_units, v_price));
  end if;
  if v_admin is not null
     and v_admin is distinct from NEW.buyer_user_id
     and v_admin is distinct from NEW.seller_user_id then
    insert into public.notifications(user_id, kind, trade_id, title, body)
    values (v_admin, 'match', NEW.id, 'Yeni uyğunlaşma — təsdiq gözlənilir',
      format('%s → %s: %s pay, %s ₼.', NEW.seller_name, NEW.buyer_name, v_units, v_price));
  end if;
  return NEW;
end; $function$;

CREATE OR REPLACE FUNCTION public.tg_trade_notify_settle()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_price text := to_char(NEW.price, 'FM999990.00');
  v_units text := to_char(NEW.units, 'FM999999990.######');
begin
  if NEW.status = 'settled' and OLD.status is distinct from 'settled' then
    if NEW.buyer_user_id is not null then
      insert into public.notifications(user_id, kind, trade_id, title, body)
      values (NEW.buyer_user_id, 'settled', NEW.id, 'Sifariş tamamlandı',
        format('Alış tamamlandı: %s pay, %s ₼.', v_units, v_price));
    end if;
    if NEW.seller_user_id is not null then
      insert into public.notifications(user_id, kind, trade_id, title, body)
      values (NEW.seller_user_id, 'settled', NEW.id, 'Sifariş tamamlandı',
        format('Satış tamamlandı: %s pay, %s ₼.', v_units, v_price));
    end if;
  end if;
  return NEW;
end; $function$;

-- Primary keys, unique and check constraints
alter table private.app_secrets add constraint app_secrets_pkey PRIMARY KEY (name);
alter table public.admin_users add constraint admin_users_pkey PRIMARY KEY (user_id);
alter table public.bank_daily_snapshots add constraint bank_daily_snapshots_pkey PRIMARY KEY (snapshot_date);
alter table public.bank_daily_snapshots add constraint bank_daily_snapshots_asset_reserve_azn_check CHECK ((asset_reserve_azn >= (0)::numeric));
alter table public.bank_daily_snapshots add constraint bank_daily_snapshots_bond_funding_azn_check CHECK ((bond_funding_azn >= (0)::numeric));
alter table public.bank_daily_snapshots add constraint bank_daily_snapshots_deposits_azn_check CHECK ((deposits_azn >= (0)::numeric));
alter table public.bank_daily_snapshots add constraint bank_daily_snapshots_loans_azn_check CHECK ((loans_azn >= (0)::numeric));
alter table public.bank_interest_accruals add constraint bank_interest_accruals_pkey PRIMARY KEY (user_id, accrual_date);
alter table public.bank_interest_accruals add constraint bank_interest_accruals_amount_azn_check CHECK (((amount_azn > (0)::numeric) AND (amount_azn <= (50)::numeric)));
alter table public.bank_interest_accruals add constraint bank_interest_accruals_base_azn_check CHECK ((base_azn >= (0)::numeric));
alter table public.bank_product_terms add constraint bank_product_terms_pkey PRIMARY KEY (product, term_months);
alter table public.bank_product_terms add constraint bank_product_terms_annual_rate_pct_check CHECK (((annual_rate_pct >= (0)::numeric) AND (annual_rate_pct <= (100)::numeric)));
alter table public.bank_product_terms add constraint bank_product_terms_product_check CHECK ((product = ANY (ARRAY['deposit'::text, 'credit'::text])));
alter table public.bank_product_terms add constraint bank_product_terms_term_months_check CHECK (((term_months >= 1) AND (term_months <= 120)));
alter table public.bond_orders add constraint bond_orders_pkey PRIMARY KEY (id);
alter table public.bond_orders add constraint bond_orders_price_check CHECK ((price > (0)::numeric));
alter table public.bond_orders add constraint bond_orders_remaining_units_check CHECK ((remaining_units >= 0));
alter table public.bond_orders add constraint bond_orders_side_check CHECK ((side = ANY (ARRAY['buy'::text, 'sell'::text])));
alter table public.bond_orders add constraint bond_orders_status_check CHECK ((status = ANY (ARRAY['open'::text, 'partial'::text, 'filled'::text, 'cancelled'::text])));
alter table public.bond_orders add constraint bond_orders_units_check CHECK ((units > 0));
alter table public.bond_payments add constraint bond_payments_pkey PRIMARY KEY (id);
alter table public.bond_payments add constraint bond_payments_amount_azn_check CHECK ((amount_azn >= (0)::numeric));
alter table public.bond_payments add constraint bond_payments_payment_kind_check CHECK ((payment_kind = ANY (ARRAY['coupon'::text, 'principal'::text])));
alter table public.bond_payments add constraint bond_payments_units_check CHECK ((units > 0));
alter table public.bond_series add constraint bond_series_pkey PRIMARY KEY (id);
alter table public.bond_series add constraint bond_series_name_key UNIQUE (name);
alter table public.bond_series add constraint bond_series_coupon_period_months_check CHECK ((coupon_period_months > 0));
alter table public.bond_series add constraint bond_series_coupon_rate_pct_check CHECK (((coupon_rate_pct >= (0)::numeric) AND (coupon_rate_pct <= (100)::numeric)));
alter table public.bond_series add constraint bond_series_dates CHECK ((maturity_date > issue_date));
alter table public.bond_series add constraint bond_series_face_value_azn_check CHECK ((face_value_azn > (0)::numeric));
alter table public.bond_series add constraint bond_series_issue_price_azn_check CHECK ((issue_price_azn > (0)::numeric));
alter table public.bond_series add constraint bond_series_status_check CHECK ((status = ANY (ARRAY['active'::text, 'matured'::text, 'cancelled'::text])));
alter table public.bond_series add constraint bond_series_total_units_check CHECK ((total_units > 0));
alter table public.bond_trades add constraint bond_trades_pkey PRIMARY KEY (id);
alter table public.bond_trades add constraint bond_trades_counterparty_kind_check CHECK ((counterparty_kind = ANY (ARRAY['p2p'::text, 'primary'::text])));
alter table public.bond_trades add constraint bond_trades_price_check CHECK ((price > (0)::numeric));
alter table public.bond_trades add constraint bond_trades_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'settled'::text, 'cancelled'::text])));
alter table public.bond_trades add constraint bond_trades_units_check CHECK ((units > 0));
alter table public.credit_offers add constraint credit_offers_pkey PRIMARY KEY (holder_name);
alter table public.credit_offers add constraint credit_offers_azn_bound CHECK (((mode <> 'azn'::text) OR (value <= (1000000)::numeric)));
alter table public.credit_offers add constraint credit_offers_mode_check CHECK ((mode = ANY (ARRAY['azn'::text, 'pct'::text])));
alter table public.credit_offers add constraint credit_offers_pct_bound CHECK (((mode <> 'pct'::text) OR (value <= (100)::numeric)));
alter table public.credit_offers add constraint credit_offers_value_check CHECK ((value > (0)::numeric));
alter table public.daily_reward_claims add constraint daily_reward_claims_pkey PRIMARY KEY (user_id, claim_date);
alter table public.daily_reward_claims add constraint daily_reward_claims_amount_azn_check CHECK (((amount_azn > (0)::numeric) AND (amount_azn <= (10)::numeric)));
alter table public.extended_hours_history add constraint extended_hours_history_pkey PRIMARY KEY (bucket_start);
alter table public.extended_hours_history add constraint extended_hours_history_change_pct_check CHECK (((change_pct >= ('-1'::integer)::numeric) AND (change_pct <= (1)::numeric)));
alter table public.extended_hours_history add constraint extended_hours_history_mode_check CHECK ((mode = ANY (ARRAY['pre'::text, 'post'::text, 'overnight'::text, 'regular'::text])));
alter table public.external_users add constraint external_users_pkey PRIMARY KEY (user_id);
alter table public.fund_config add constraint fund_config_pkey PRIMARY KEY (id);
alter table public.fund_config add constraint fund_config_singleton CHECK ((id = 1));
alter table public.fund_minute_snapshots add constraint fund_minute_snapshots_pkey PRIMARY KEY (minute_bucket);
alter table public.fund_minute_snapshots add constraint fund_minute_snapshots_unit_price_azn_check CHECK ((unit_price_azn >= (0)::numeric));
alter table public.fund_news add constraint fund_news_pkey PRIMARY KEY (id);
alter table public.fund_news add constraint fund_news_body_check CHECK (((char_length(body) >= 1) AND (char_length(body) <= 8000)));
alter table public.fund_news add constraint fund_news_ticker_check CHECK (((ticker IS NULL) OR ((char_length(ticker) >= 1) AND (char_length(ticker) <= 12))));
alter table public.fund_news add constraint fund_news_title_check CHECK (((char_length(title) >= 1) AND (char_length(title) <= 200)));
alter table public.fund_settings add constraint fund_settings_pkey PRIMARY KEY (key);
alter table public.momentum_week_history add constraint momentum_week_history_pkey PRIMARY KEY (week_start, symbol);
alter table public.momentum_week_history add constraint momentum_week_history_rank_check CHECK ((rank >= 1));
alter table public.momentum_week_history add constraint momentum_week_history_score_check CHECK (((score >= (0)::numeric) AND (score <= (100)::numeric)));
alter table public.notifications add constraint notifications_pkey PRIMARY KEY (id);
alter table public.notifications add constraint notifications_kind_check CHECK ((kind = ANY (ARRAY['match'::text, 'settled'::text, 'payment_due'::text, 'debt_notice'::text, 'announcement'::text, 'personal_debt'::text])));
alter table public.opening_balances add constraint opening_balances_pkey PRIMARY KEY (holder_name);
alter table public.orders add constraint orders_pkey PRIMARY KEY (id);
alter table public.orders add constraint orders_price_check CHECK ((price > (0)::numeric));
alter table public.orders add constraint orders_remaining_units_check CHECK ((remaining_units >= (0)::numeric));
alter table public.orders add constraint orders_side_check CHECK ((side = ANY (ARRAY['buy'::text, 'sell'::text])));
alter table public.orders add constraint orders_status_check CHECK ((status = ANY (ARRAY['open'::text, 'partial'::text, 'filled'::text, 'cancelled'::text])));
alter table public.orders add constraint orders_units_check CHECK ((units > (0)::numeric));
alter table public.personal_debts add constraint personal_debts_pkey PRIMARY KEY (id);
alter table public.personal_debts add constraint personal_debts_amount_azn_check CHECK (((amount_azn IS NULL) OR ((amount_azn > (0)::numeric) AND (amount_azn <= (1000000)::numeric))));
alter table public.personal_debts add constraint personal_debts_installments_paid_check CHECK ((installments_paid >= 0));
alter table public.personal_debts add constraint personal_debts_installments_total_check CHECK (((installments_total IS NULL) OR ((installments_total >= 2) AND (installments_total <= 120))));
alter table public.personal_debts add constraint personal_debts_note_check CHECK (((note IS NULL) OR (length(note) <= 200)));
alter table public.personal_debts add constraint personal_debts_remind_days_before_check CHECK (((remind_days_before >= 0) AND (remind_days_before <= 30)));
alter table public.personal_debts add constraint personal_debts_title_check CHECK (((length(btrim(title)) >= 1) AND (length(btrim(title)) <= 80)));
alter table public.price_history add constraint price_history_pkey PRIMARY KEY (id);
alter table public.price_history add constraint price_history_recorded_at_key UNIQUE (recorded_at);
alter table public.push_subscriptions add constraint push_subscriptions_pkey PRIMARY KEY (endpoint);
alter table public.registrations add constraint registrations_pkey PRIMARY KEY (user_id);
alter table public.trades add constraint trades_pkey PRIMARY KEY (id);
alter table public.trades add constraint trades_counterparty_kind_check CHECK ((counterparty_kind = ANY (ARRAY['p2p'::text, 'fund_buy'::text, 'fund_sell'::text])));
alter table public.trades add constraint trades_price_check CHECK ((price > (0)::numeric));
alter table public.trades add constraint trades_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'settled'::text, 'cancelled'::text])));
alter table public.trades add constraint trades_units_check CHECK ((units > (0)::numeric));

-- Indexes
CREATE INDEX bank_interest_accruals_unsettled_idx ON public.bank_interest_accruals USING btree (user_id) WHERE (settled_at IS NULL);
CREATE INDEX bond_orders_open_buy_idx ON public.bond_orders USING btree (series_id, price DESC, created_at) WHERE ((side = 'buy'::text) AND (status = ANY (ARRAY['open'::text, 'partial'::text])));
CREATE INDEX bond_orders_open_sell_idx ON public.bond_orders USING btree (series_id, price, created_at) WHERE ((side = 'sell'::text) AND (status = ANY (ARRAY['open'::text, 'partial'::text])));
CREATE INDEX bond_orders_user_idx ON public.bond_orders USING btree (user_id);
CREATE INDEX bond_payments_series_idx ON public.bond_payments USING btree (series_id, due_date);
CREATE UNIQUE INDEX bond_payments_unique_idx ON public.bond_payments USING btree (series_id, payment_kind, due_date, public.norm(holder_name));
CREATE INDEX bond_payments_user_idx ON public.bond_payments USING btree (user_id);
CREATE INDEX bond_trades_buyer_idx ON public.bond_trades USING btree (buyer_user_id);
CREATE INDEX bond_trades_names_idx ON public.bond_trades USING btree (buyer_name, seller_name);
CREATE INDEX bond_trades_seller_idx ON public.bond_trades USING btree (seller_user_id);
CREATE INDEX bond_trades_series_idx ON public.bond_trades USING btree (series_id, status);
CREATE INDEX daily_reward_claims_unsettled_idx ON public.daily_reward_claims USING btree (user_id) WHERE (settled_at IS NULL);
CREATE INDEX fund_minute_snapshots_taken_idx ON public.fund_minute_snapshots USING btree (taken_at);
CREATE INDEX fund_news_created_at_idx ON public.fund_news USING btree (created_at DESC);
CREATE UNIQUE INDEX notifications_dedupe_key_key ON public.notifications USING btree (dedupe_key);
CREATE INDEX notifications_user_idx ON public.notifications USING btree (user_id, read, created_at DESC);
CREATE INDEX orders_open_buy_idx ON public.orders USING btree (price DESC, created_at) WHERE ((side = 'buy'::text) AND (status = ANY (ARRAY['open'::text, 'partial'::text])));
CREATE INDEX orders_open_sell_idx ON public.orders USING btree (price, created_at) WHERE ((side = 'sell'::text) AND (status = ANY (ARRAY['open'::text, 'partial'::text])));
CREATE INDEX orders_user_idx ON public.orders USING btree (user_id);
CREATE INDEX personal_debts_user_idx ON public.personal_debts USING btree (user_id, due_date);
CREATE INDEX push_subscriptions_user_idx ON public.push_subscriptions USING btree (user_id);
CREATE INDEX trades_buyer_idx ON public.trades USING btree (buyer_user_id);
CREATE INDEX trades_names_idx ON public.trades USING btree (buyer_name, seller_name);
CREATE INDEX trades_seller_idx ON public.trades USING btree (seller_user_id);
CREATE INDEX trades_status_idx ON public.trades USING btree (status);

-- Foreign keys
alter table public.bank_interest_accruals add constraint bank_interest_accruals_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.bond_orders add constraint bond_orders_series_id_fkey FOREIGN KEY (series_id) REFERENCES public.bond_series(id);
alter table public.bond_payments add constraint bond_payments_series_id_fkey FOREIGN KEY (series_id) REFERENCES public.bond_series(id);
alter table public.bond_trades add constraint bond_trades_buy_order_id_fkey FOREIGN KEY (buy_order_id) REFERENCES public.bond_orders(id);
alter table public.bond_trades add constraint bond_trades_sell_order_id_fkey FOREIGN KEY (sell_order_id) REFERENCES public.bond_orders(id);
alter table public.bond_trades add constraint bond_trades_series_id_fkey FOREIGN KEY (series_id) REFERENCES public.bond_series(id);
alter table public.daily_reward_claims add constraint daily_reward_claims_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.external_users add constraint external_users_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.fund_news add constraint fund_news_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
alter table public.personal_debts add constraint personal_debts_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.registrations add constraint registrations_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.trades add constraint trades_buy_order_id_fkey FOREIGN KEY (buy_order_id) REFERENCES public.orders(id);
alter table public.trades add constraint trades_sell_order_id_fkey FOREIGN KEY (sell_order_id) REFERENCES public.orders(id);

-- Triggers
CREATE TRIGGER pin_full_name BEFORE INSERT OR UPDATE ON auth.users FOR EACH ROW EXECUTE FUNCTION public.pin_full_name();
CREATE TRIGGER bond_trade_notify_insert AFTER INSERT ON public.bond_trades FOR EACH ROW EXECUTE FUNCTION public.tg_bond_trade_notify_insert();
CREATE TRIGGER bond_trade_notify_settle AFTER UPDATE ON public.bond_trades FOR EACH ROW EXECUTE FUNCTION public.tg_bond_trade_notify_settle();
CREATE TRIGGER trade_notify_insert AFTER INSERT ON public.trades FOR EACH ROW EXECUTE FUNCTION public.tg_trade_notify_insert();
CREATE TRIGGER trade_notify_settle AFTER UPDATE ON public.trades FOR EACH ROW EXECUTE FUNCTION public.tg_trade_notify_settle();

-- Event triggers (a new project may already ship one of the same name, so drop first)
drop event trigger if exists ensure_rls;
create event trigger ensure_rls on ddl_command_end when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO') execute function public.rls_auto_enable();

-- Row level security
alter table public.admin_users enable row level security;
alter table public.bank_daily_snapshots enable row level security;
alter table public.bank_interest_accruals enable row level security;
alter table public.bank_product_terms enable row level security;
alter table public.bond_orders enable row level security;
alter table public.bond_payments enable row level security;
alter table public.bond_series enable row level security;
alter table public.bond_trades enable row level security;
alter table public.credit_offers enable row level security;
alter table public.daily_reward_claims enable row level security;
alter table public.extended_hours_history enable row level security;
alter table public.external_users enable row level security;
alter table public.fund_config enable row level security;
alter table public.fund_minute_snapshots enable row level security;
alter table public.fund_news enable row level security;
alter table public.fund_settings enable row level security;
alter table public.momentum_week_history enable row level security;
alter table public.notifications enable row level security;
alter table public.opening_balances enable row level security;
alter table public.orders enable row level security;
alter table public.personal_debts enable row level security;
alter table public.price_history enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.registrations enable row level security;
alter table public.trades enable row level security;

-- Policies
create policy "bank_daily_snapshots read" on public.bank_daily_snapshots as permissive for select to authenticated
  using (true);
create policy "bank_interest_accruals read" on public.bank_interest_accruals as permissive for select to authenticated
  using (((auth.uid() = user_id) OR public.is_fund_admin()));
create policy "bank_product_terms read" on public.bank_product_terms as permissive for select to anon, authenticated
  using (true);
create policy "bond_orders select own" on public.bond_orders as permissive for select to authenticated
  using (((user_id = auth.uid()) OR public.is_fund_admin()));
create policy "bond_payments select own" on public.bond_payments as permissive for select to authenticated
  using (((user_id = auth.uid()) OR public.is_fund_admin()));
create policy "bond_series read" on public.bond_series as permissive for select to authenticated
  using (true);
create policy "bond_trades select own" on public.bond_trades as permissive for select to authenticated
  using (((buyer_user_id = auth.uid()) OR (seller_user_id = auth.uid()) OR public.is_fund_admin()));
create policy "credit_offers read own" on public.credit_offers as permissive for select to authenticated
  using ((public.is_fund_admin() OR (public.norm(holder_name) = public.norm(COALESCE(((auth.jwt() -> 'user_metadata'::text) ->> 'full_name'::text), ((auth.jwt() -> 'user_metadata'::text) ->> 'name'::text), ((auth.jwt() -> 'user_metadata'::text) ->> 'display_name'::text), ''::text)))));
create policy "daily_reward_claims read" on public.daily_reward_claims as permissive for select to authenticated
  using (((auth.uid() = user_id) OR public.is_fund_admin()));
create policy "extended_hours_history read" on public.extended_hours_history as permissive for select to authenticated
  using (true);
create policy "fund_config read" on public.fund_config as permissive for select to authenticated
  using (true);
create policy "fund_minute_snapshots read" on public.fund_minute_snapshots as permissive for select to authenticated
  using (true);
create policy fund_news_admin_delete on public.fund_news as permissive for delete to authenticated
  using (public.is_fund_admin());
create policy fund_news_admin_insert on public.fund_news as permissive for insert to authenticated
  with check (public.is_fund_admin());
create policy fund_news_admin_update on public.fund_news as permissive for update to authenticated
  using (public.is_fund_admin())
  with check (public.is_fund_admin());
create policy fund_news_read on public.fund_news as permissive for select to authenticated
  using (true);
create policy "fund_settings admin delete" on public.fund_settings as permissive for delete to authenticated
  using (( SELECT public.is_fund_admin() AS is_fund_admin));
create policy "fund_settings admin insert" on public.fund_settings as permissive for insert to authenticated
  with check (( SELECT public.is_fund_admin() AS is_fund_admin));
create policy "fund_settings admin update" on public.fund_settings as permissive for update to authenticated
  using (( SELECT public.is_fund_admin() AS is_fund_admin))
  with check (( SELECT public.is_fund_admin() AS is_fund_admin));
create policy "fund_settings read" on public.fund_settings as permissive for select to public
  using (true);
create policy "momentum_week_history read" on public.momentum_week_history as permissive for select to authenticated
  using (true);
create policy "notifications select own" on public.notifications as permissive for select to authenticated
  using ((user_id = auth.uid()));
create policy "orders select own" on public.orders as permissive for select to authenticated
  using (((user_id = auth.uid()) OR public.is_fund_admin()));
create policy "personal_debts select own" on public.personal_debts as permissive for select to authenticated
  using ((user_id = auth.uid()));
create policy "price_history read" on public.price_history as permissive for select to anon, authenticated
  using (true);
create policy "push_subs delete own" on public.push_subscriptions as permissive for delete to authenticated
  using ((user_id = auth.uid()));
create policy "push_subs insert own" on public.push_subscriptions as permissive for insert to authenticated
  with check ((user_id = auth.uid()));
create policy "push_subs select own" on public.push_subscriptions as permissive for select to authenticated
  using ((user_id = auth.uid()));
create policy "push_subs update own" on public.push_subscriptions as permissive for update to authenticated
  using ((user_id = auth.uid()))
  with check ((user_id = auth.uid()));
create policy "trades select own" on public.trades as permissive for select to authenticated
  using (((buyer_user_id = auth.uid()) OR (seller_user_id = auth.uid()) OR public.is_fund_admin()));
create policy news_images_admin_delete on storage.objects as permissive for delete to authenticated
  using (((bucket_id = 'news'::text) AND public.is_fund_admin()));
create policy news_images_admin_insert on storage.objects as permissive for insert to authenticated
  with check (((bucket_id = 'news'::text) AND public.is_fund_admin()));

-- Schema privileges
revoke all on schema private from public, anon, authenticated, service_role;

-- Table, view and sequence privileges. Explicit, so the result does not depend on the
-- default privileges of the project the script runs in.
revoke all on table private.app_secrets from public, anon, authenticated, service_role;
revoke all on table public.admin_users from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.admin_users to service_role;
revoke all on table public.bank_daily_snapshots from public, anon, authenticated, service_role;
grant select on table public.bank_daily_snapshots to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.bank_daily_snapshots to service_role;
revoke all on table public.bank_interest_accruals from public, anon, authenticated, service_role;
grant select on table public.bank_interest_accruals to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.bank_interest_accruals to service_role;
revoke all on table public.bank_product_terms from public, anon, authenticated, service_role;
grant select on table public.bank_product_terms to anon;
grant select on table public.bank_product_terms to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.bank_product_terms to service_role;
revoke all on table public.bond_orders from public, anon, authenticated, service_role;
grant select on table public.bond_orders to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.bond_orders to service_role;
revoke all on table public.bond_payments from public, anon, authenticated, service_role;
grant select on table public.bond_payments to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.bond_payments to service_role;
revoke all on table public.bond_series from public, anon, authenticated, service_role;
grant select on table public.bond_series to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.bond_series to service_role;
revoke all on table public.bond_trades from public, anon, authenticated, service_role;
grant select on table public.bond_trades to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.bond_trades to service_role;
revoke all on table public.credit_offers from public, anon, authenticated, service_role;
grant select on table public.credit_offers to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.credit_offers to service_role;
revoke all on table public.daily_reward_claims from public, anon, authenticated, service_role;
grant select on table public.daily_reward_claims to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.daily_reward_claims to service_role;
revoke all on table public.extended_hours_history from public, anon, authenticated, service_role;
grant select on table public.extended_hours_history to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.extended_hours_history to service_role;
revoke all on table public.external_users from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.external_users to service_role;
revoke all on table public.fund_config from public, anon, authenticated, service_role;
grant select on table public.fund_config to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.fund_config to service_role;
revoke all on table public.fund_minute_snapshots from public, anon, authenticated, service_role;
grant select on table public.fund_minute_snapshots to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.fund_minute_snapshots to service_role;
revoke all on table public.fund_news from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.fund_news to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.fund_news to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.fund_news to service_role;
revoke all on table public.fund_settings from public, anon, authenticated, service_role;
grant select on table public.fund_settings to anon;
grant delete, insert, select, update on table public.fund_settings to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.fund_settings to service_role;
revoke all on table public.momentum_week_history from public, anon, authenticated, service_role;
grant select on table public.momentum_week_history to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.momentum_week_history to service_role;
revoke all on table public.notifications from public, anon, authenticated, service_role;
grant select on table public.notifications to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.notifications to service_role;
revoke all on table public.opening_balances from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.opening_balances to service_role;
revoke all on table public.orders from public, anon, authenticated, service_role;
grant select on table public.orders to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.orders to service_role;
revoke all on table public.personal_debts from public, anon, authenticated, service_role;
grant select on table public.personal_debts to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.personal_debts to service_role;
revoke all on table public.price_history from public, anon, authenticated, service_role;
grant select on table public.price_history to anon;
grant select on table public.price_history to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.price_history to service_role;
revoke all on sequence public.price_history_id_seq from public, anon, authenticated, service_role;
grant select, update, usage on sequence public.price_history_id_seq to service_role;
revoke all on table public.push_subscriptions from public, anon, authenticated, service_role;
grant delete, insert, select, update on table public.push_subscriptions to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.push_subscriptions to service_role;
revoke all on table public.registrations from public, anon, authenticated, service_role;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.registrations to service_role;
revoke all on table public.trades from public, anon, authenticated, service_role;
grant select on table public.trades to authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.trades to service_role;

-- Function privileges
revoke all on function public.accrue_bank_interest(text,numeric) from public, anon, authenticated, service_role;
grant execute on function public.accrue_bank_interest(text,numeric) to authenticated, service_role;
revoke all on function public.admin_approve_registration(uuid,text,boolean) from public, anon, authenticated, service_role;
grant execute on function public.admin_approve_registration(uuid,text,boolean) to authenticated, service_role;
revoke all on function public.admin_broadcast_notification(text,text) from public, anon, authenticated, service_role;
grant execute on function public.admin_broadcast_notification(text,text) to authenticated, service_role;
revoke all on function public.admin_cancel_bond_series(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_cancel_bond_series(uuid) to authenticated, service_role;
revoke all on function public.admin_delete_credit_offer(text) from public, anon, authenticated, service_role;
grant execute on function public.admin_delete_credit_offer(text) to authenticated, service_role;
revoke all on function public.admin_issue_bond_series(text,numeric,numeric,integer,integer,numeric,numeric) from public, anon, authenticated, service_role;
grant execute on function public.admin_issue_bond_series(text,numeric,numeric,integer,integer,numeric,numeric) to authenticated, service_role;
revoke all on function public.admin_link_registration(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_link_registration(uuid,uuid) to authenticated, service_role;
revoke all on function public.admin_list_app_users() from public, anon, authenticated, service_role;
grant execute on function public.admin_list_app_users() to authenticated, service_role;
revoke all on function public.admin_list_registrations() from public, anon, authenticated, service_role;
grant execute on function public.admin_list_registrations() to authenticated, service_role;
revoke all on function public.admin_push_context(text) from public, anon, authenticated, service_role;
grant execute on function public.admin_push_context(text) to anon, authenticated, service_role;
revoke all on function public.admin_reject_registration(uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_reject_registration(uuid) to authenticated, service_role;
revoke all on function public.admin_send_debt_notice(text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.admin_send_debt_notice(text,text,text) to authenticated, service_role;
revoke all on function public.admin_send_user_notice(text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.admin_send_user_notice(text,text,text) to authenticated, service_role;
revoke all on function public.admin_set_bank_product_terms(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.admin_set_bank_product_terms(text,jsonb) to authenticated, service_role;
revoke all on function public.admin_set_credit_offer(text,text,numeric) from public, anon, authenticated, service_role;
grant execute on function public.admin_set_credit_offer(text,text,numeric) to authenticated, service_role;
revoke all on function public.admin_set_external(uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function public.admin_set_external(uuid,boolean) to authenticated, service_role;
revoke all on function public.admin_settle_bank_interest(text) from public, anon, authenticated, service_role;
grant execute on function public.admin_settle_bank_interest(text) to authenticated, service_role;
revoke all on function public.admin_settle_daily_rewards(text) from public, anon, authenticated, service_role;
grant execute on function public.admin_settle_daily_rewards(text) to authenticated, service_role;
revoke all on function public.available_to_sell(text) from public, anon, authenticated, service_role;
grant execute on function public.available_to_sell(text) to service_role;
revoke all on function public.bank_founder_position() from public, anon, authenticated, service_role;
grant execute on function public.bank_founder_position() to authenticated, service_role;
revoke all on function public.bank_unsettled_totals() from public, anon, authenticated, service_role;
grant execute on function public.bank_unsettled_totals() to authenticated, service_role;
revoke all on function public.bond_available_to_sell(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.bond_available_to_sell(uuid,text) to service_role;
revoke all on function public.bond_effective_units(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.bond_effective_units(uuid,text) to service_role;
revoke all on function public.bond_funding_azn() from public, anon, authenticated, service_role;
grant execute on function public.bond_funding_azn() to anon, authenticated, service_role;
revoke all on function public.bond_funding_breakdown() from public, anon, authenticated, service_role;
grant execute on function public.bond_funding_breakdown() to authenticated, service_role;
revoke all on function public.bond_market_status() from public, anon, authenticated, service_role;
grant execute on function public.bond_market_status() to authenticated, service_role;
revoke all on function public.bond_order_book(uuid) from public, anon, authenticated, service_role;
grant execute on function public.bond_order_book(uuid) to authenticated, service_role;
revoke all on function public.bond_primary_available(uuid) from public, anon, authenticated, service_role;
grant execute on function public.bond_primary_available(uuid) to service_role;
revoke all on function public.cancel_bond_order(uuid) from public, anon, authenticated, service_role;
grant execute on function public.cancel_bond_order(uuid) to authenticated, service_role;
revoke all on function public.cancel_order(uuid) from public, anon, authenticated, service_role;
grant execute on function public.cancel_order(uuid) to authenticated, service_role;
revoke all on function public.claim_daily_reward(text) from public, anon, authenticated, service_role;
grant execute on function public.claim_daily_reward(text) to authenticated, service_role;
revoke all on function public.clear_my_notifications() from public, anon, authenticated, service_role;
grant execute on function public.clear_my_notifications() to authenticated, service_role;
revoke all on function public.committed_public_units() from public, anon, authenticated, service_role;
grant execute on function public.committed_public_units() to service_role;
revoke all on function public.confirm_bond_trade(uuid) from public, anon, authenticated, service_role;
grant execute on function public.confirm_bond_trade(uuid) to authenticated, service_role;
revoke all on function public.confirm_trade(uuid) from public, anon, authenticated, service_role;
grant execute on function public.confirm_trade(uuid) to authenticated, service_role;
revoke all on function public.create_payment_notification(text,text,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.create_payment_notification(text,text,text,text,text) to anon, authenticated, service_role;
revoke all on function public.credit_offer_interest(numeric) from public, anon, authenticated, service_role;
grant execute on function public.credit_offer_interest(numeric) to authenticated, service_role;
revoke all on function public.delete_bond_order(uuid) from public, anon, authenticated, service_role;
grant execute on function public.delete_bond_order(uuid) to authenticated, service_role;
revoke all on function public.delete_order(uuid) from public, anon, authenticated, service_role;
grant execute on function public.delete_order(uuid) to authenticated, service_role;
revoke all on function public.delete_personal_debt(uuid) from public, anon, authenticated, service_role;
grant execute on function public.delete_personal_debt(uuid) to authenticated, service_role;
revoke all on function public.effective_units(text) from public, anon, authenticated, service_role;
grant execute on function public.effective_units(text) to service_role;
revoke all on function public.external_committed_units() from public, anon, authenticated, service_role;
grant execute on function public.external_committed_units() to service_role;
revoke all on function public.fund_admin_user_id() from public, anon, authenticated, service_role;
grant execute on function public.fund_admin_user_id() to service_role;
revoke all on function public.fund_sell_capacity() from public, anon, authenticated, service_role;
grant execute on function public.fund_sell_capacity() to service_role;
revoke all on function public.get_minute_series(integer,integer,text) from public, anon, authenticated, service_role;
grant execute on function public.get_minute_series(integer,integer,text) to authenticated, service_role;
revoke all on function public.holder_committed_units(text) from public, anon, authenticated, service_role;
grant execute on function public.holder_committed_units(text) to service_role;
revoke all on function public.is_external_user() from public, anon, authenticated, service_role;
grant execute on function public.is_external_user() to authenticated, service_role;
revoke all on function public.is_fund_admin() from public, anon, authenticated, service_role;
grant execute on function public.is_fund_admin() to authenticated, service_role;
revoke all on function public.mark_notifications_read(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated, service_role;
revoke all on function public.market_status() from public, anon, authenticated, service_role;
grant execute on function public.market_status() to authenticated, service_role;
revoke all on function public.my_access() from public, anon, authenticated, service_role;
grant execute on function public.my_access() to authenticated, service_role;
revoke all on function public.my_available_to_sell() from public, anon, authenticated, service_role;
grant execute on function public.my_available_to_sell() to authenticated, service_role;
revoke all on function public.my_external_buy_capacity() from public, anon, authenticated, service_role;
grant execute on function public.my_external_buy_capacity() to authenticated, service_role;
revoke all on function public.norm(text) from public, anon, authenticated, service_role;
grant execute on function public.norm(text) to anon, authenticated, public, service_role;
revoke all on function public.order_book() from public, anon, authenticated, service_role;
grant execute on function public.order_book() to authenticated, service_role;
revoke all on function public.pin_full_name() from public, anon, authenticated, service_role;
grant execute on function public.pin_full_name() to service_role, supabase_auth_admin;
revoke all on function public.place_bond_order(uuid,text,numeric,numeric) from public, anon, authenticated, service_role;
grant execute on function public.place_bond_order(uuid,text,numeric,numeric) to authenticated, service_role;
revoke all on function public.place_order(text,numeric,numeric) from public, anon, authenticated, service_role;
grant execute on function public.place_order(text,numeric,numeric) to authenticated, service_role;
revoke all on function public.record_bank_daily_snapshot(text,numeric,numeric,numeric) from public, anon, authenticated, service_role;
grant execute on function public.record_bank_daily_snapshot(text,numeric,numeric,numeric) to anon, authenticated, service_role;
revoke all on function public.record_bond_payment(uuid,text,date) from public, anon, authenticated, service_role;
grant execute on function public.record_bond_payment(uuid,text,date) to authenticated, service_role;
revoke all on function public.record_extended_snapshot(text,numeric) from public, anon, authenticated, service_role;
grant execute on function public.record_extended_snapshot(text,numeric) to authenticated, service_role;
revoke all on function public.record_minute_snapshot(text,numeric,numeric,numeric,text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.record_minute_snapshot(text,numeric,numeric,numeric,text,jsonb) to anon, authenticated, service_role;
revoke all on function public.record_momentum_week(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.record_momentum_week(jsonb) to authenticated, service_role;
revoke all on function public.record_momentum_week_cron(jsonb,text) from public, anon, authenticated, service_role;
grant execute on function public.record_momentum_week_cron(jsonb,text) to anon, authenticated, service_role;
revoke all on function public.record_price_cron(numeric,text,text) from public, anon, authenticated, service_role;
grant execute on function public.record_price_cron(numeric,text,text) to anon, authenticated, service_role;
revoke all on function public.record_session_minute(text,text,numeric) from public, anon, authenticated, service_role;
grant execute on function public.record_session_minute(text,text,numeric) to anon, authenticated, service_role;
revoke all on function public.refresh_fund_price(numeric,text) from public, anon, authenticated, service_role;
grant execute on function public.refresh_fund_price(numeric,text) to authenticated, service_role;
revoke all on function public.reject_bond_trade(uuid) from public, anon, authenticated, service_role;
grant execute on function public.reject_bond_trade(uuid) to authenticated, service_role;
revoke all on function public.reject_trade(uuid) from public, anon, authenticated, service_role;
grant execute on function public.reject_trade(uuid) to authenticated, service_role;
revoke all on function public.rls_auto_enable() from public, anon, authenticated, service_role;
grant execute on function public.rls_auto_enable() to anon, authenticated, public, service_role;
revoke all on function public.save_personal_debt(text,date,numeric,text,integer,boolean,integer,uuid) from public, anon, authenticated, service_role;
grant execute on function public.save_personal_debt(text,date,numeric,text,integer,boolean,integer,uuid) to authenticated, service_role;
revoke all on function public.set_personal_debt_paid(uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function public.set_personal_debt_paid(uuid,boolean) to authenticated, service_role;
revoke all on function public.submit_registration(text,text) from public, anon, authenticated, service_role;
grant execute on function public.submit_registration(text,text) to authenticated, service_role;
revoke all on function public.sync_fund_state(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.sync_fund_state(jsonb) to authenticated, service_role;
revoke all on function public.sync_payment_notifications(text,jsonb,text) from public, anon, authenticated, service_role;
grant execute on function public.sync_payment_notifications(text,jsonb,text) to anon, authenticated, service_role;
revoke all on function public.sync_personal_debt_reminders(text) from public, anon, authenticated, service_role;
grant execute on function public.sync_personal_debt_reminders(text) to anon, authenticated, service_role;
revoke all on function public.tg_bond_trade_notify_insert() from public, anon, authenticated, service_role;
grant execute on function public.tg_bond_trade_notify_insert() to service_role;
revoke all on function public.tg_bond_trade_notify_settle() from public, anon, authenticated, service_role;
grant execute on function public.tg_bond_trade_notify_settle() to service_role;
revoke all on function public.tg_trade_notify_insert() from public, anon, authenticated, service_role;
grant execute on function public.tg_trade_notify_insert() to service_role;
revoke all on function public.tg_trade_notify_settle() from public, anon, authenticated, service_role;
grant execute on function public.tg_trade_notify_settle() to service_role;

-- Default privileges for objects postgres creates later (what later migrations assume)
alter default privileges for role postgres in schema public grant select, update, usage on sequences to anon;
alter default privileges for role postgres in schema public grant select, update, usage on sequences to authenticated;
alter default privileges for role postgres in schema public grant select, update, usage on sequences to service_role;
alter default privileges for role postgres in schema public grant execute on functions to anon;
alter default privileges for role postgres in schema public grant execute on functions to authenticated;
alter default privileges for role postgres in schema public grant execute on functions to service_role;
alter default privileges for role postgres in schema public grant delete, insert, maintain, references, select, trigger, truncate, update on tables to anon;
alter default privileges for role postgres in schema public grant delete, insert, maintain, references, select, trigger, truncate, update on tables to authenticated;
alter default privileges for role postgres in schema public grant delete, insert, maintain, references, select, trigger, truncate, update on tables to service_role;

-- Comments
comment on function public.pin_full_name() is 'BEFORE INSERT OR UPDATE on auth.users: supabase_auth_admin (OAuth logins, sign-ups, auth.updateUser) can never set or change full_name/name/display_name; only postgres can.';

-- Realtime publication
alter publication supabase_realtime add table public.price_history;

-- Storage buckets: the bucket rows only, the files in them are not part of this file
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('news', 'news', true, null, null) on conflict (id) do nothing;

-- pg_cron jobs. Their secrets are read from Vault at run time; anything that looks like
-- an inline token is replaced with <REDACTED>. The URLs are the production deployment.
select cron.schedule('irf-bank-daily-snapshot', '5 21,3,9 * * *', $job$
  select net.http_get(
    url := 'https://ismayilrifahfondu-six.vercel.app/api/record-bank-daily',
    headers := jsonb_build_object('Authorization',
      'Bearer ' || (select decrypted_secret
                     from vault.decrypted_secrets
                     where name = 'minute-cron-bearer')),
    timeout_milliseconds := 8000);
$job$);

select cron.schedule('irf-minute-snapshot', '* * * * *', $job$
  select net.http_get(
    url := 'https://ismayilrifahfondu-six.vercel.app/api/record-minute',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'minute-cron-bearer')
    ),
    timeout_milliseconds := 8000
  );
  $job$);

select cron.schedule('irf-prune-cron-log', '17 2 * * *', $job$delete from cron.job_run_details where end_time < now() - interval '7 days'$job$);

select cron.schedule('irf-vacuum-cron-log', '27 2 * * *', $job$vacuum cron.job_run_details$job$);

select cron.schedule('irf-vacuum-http-responses', '37 2 * * *', $job$vacuum net._http_response$job$);

-- Vault secrets: names only, values are never captured. What each one must hold is in
-- supabase/RESTORE.md.
--   minute-cron-bearer: Bearer for the minutely fund snapshot cron

-- Rows expected in private.app_secrets: names only, values are never captured.
--   market_refresh_secret, payment_reminder_secret

-- Captured: 26 tables, 0 views, 1 sequences, 80 functions, 5 triggers, 32 policies, 5 cron jobs.
