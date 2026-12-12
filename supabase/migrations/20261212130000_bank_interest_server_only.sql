-- ============================================================
-- Günlük faiz: the deposit the interest is computed on can no
-- longer be chosen by the caller.
--
-- Before (live definition dumped from production on 2026-12-12, equal to
-- 20260823100000_bank_interest.sql, md5 of the body
-- 35ca488401074031c722a7a445792125):
--   accrue_bank_interest(p_holder_name text, p_deposit_azn numeric)
--   security definer, executable by every signed-in account, and it only
--   checked that someone was signed in. Both arguments came from the
--   caller. Any login, external members included, could call it straight
--   through the API with a deposit of up to 100 000 ₼, or under another
--   holder's name, and book daily interest for itself at 10 % a year, 60
--   days back. Those rows count into the caller's shown balance and are
--   what "Günlük faiz · Hesablaşdır" turns into Sheet money.
--
-- After:
--   accrue_bank_interest(p_secret, p_user_id, p_holder_name, p_deposit_azn)
--   The same arithmetic, behind the shared server secret in
--   private.app_secrets ('payment_reminder_secret', the one the price
--   record, the reminders and the backup already use). Only the app
--   server knows it: the /bank render reads the holder's row from the
--   Google Sheet (Postgres cannot see the Sheet) and passes the deposit
--   and the Sheet name together with the secret, for the login it has
--   just verified. A browser session has no secret, so it has nothing to
--   call. The old two-argument function is removed, not just closed, so
--   no later grant can reopen it.
--
-- What does not change: bank_interest_accruals and every row in it, the
-- rate, the 60-day catch-up, the 100 000 ₼ cap, one row per login per day,
-- the readers (bank_unsettled_totals, bank_founder_position, the nightly
-- bank snapshot, the backup) and admin_settle_bank_interest.
--
-- Deploy order: either way round, on the same day. While only one half is
-- live (old site + this function, or new site + the old function) the
-- call finds no function (PGRST202), the page logs it and keeps showing
-- the rows it has. Nothing is lost: the first render with both halves in
-- place books the missed days (up to 60) by itself.
--
-- Nothing else in the database refers to the old function (checked on
-- production: no function body, view, policy or dependency names it).
-- ============================================================

drop function if exists public.accrue_bank_interest(text, numeric);

-- Accrue the missing days for one login, through YESTERDAY (Baku) — day
-- D's interest becomes balance on D+1. Idempotent: the primary key makes
-- every day accrue at most once, so repeat calls are no-ops. The deposit
-- base comes from the Google Sheet, which Postgres can't see, so the app
-- server passes it in; it is clamped to a sane family-scale cap and
-- recorded in base_azn so İsmayıl's settlement view can audit every
-- figure before any money moves. Catch-up is bounded to 60 days and uses
-- today's balance as the base for missed days (deterministic, and the
-- approximation is visible in base_azn).
create or replace function public.accrue_bank_interest(
  p_secret      text,
  p_user_id     uuid,
  p_holder_name text,
  p_deposit_azn numeric
)
returns json
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_secret    text;
  v_uid       uuid := p_user_id;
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
  -- Server-only. The deposit and the holder name are whatever the caller
  -- says, so the caller must be the app server, which read them from the
  -- Sheet and proves itself with the shared secret. The secret, not the
  -- role, is the guard: a signed-in browser session does not have it.
  select value into v_secret
    from private.app_secrets
   where name = 'payment_reminder_secret';
  if v_secret is null or p_secret is null or p_secret <> v_secret then
    raise exception 'not authorized' using errcode = '42501';
  end if;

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
end; $$;

-- The /bank render calls this with the viewer's own session (role
-- authenticated) plus the secret. anon has no use for it.
revoke all on function public.accrue_bank_interest(text, uuid, text, numeric) from public, anon;
grant execute on function public.accrue_bank_interest(text, uuid, text, numeric) to authenticated;
