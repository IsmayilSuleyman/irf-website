-- ============================================================
-- 23/5 trading: record the night session like any other live session.
--
-- US equities trade 23/5 since Sunday 2026-12-06: a night session runs
-- 21:00–04:00 ET (06:00–13:00 Baku in winter) on the evening before each
-- trading day. The site now prices it live (lib/sessionPricing), so its
-- minutely % move is recorded for the badge's hover chart under a new
-- 'overnight' mode, next to 'pre', 'post' and 'regular'. The closed state
-- (20:00–21:00 pause, weekends, holidays) still never records.
--
-- Only the mode list changes. Both function bodies are prod's live
-- definitions as dumped on 2026-12-09 (identical to
-- 20261103150000_session_history_minutely.sql), so nothing else drifts.
-- Until this is applied, overnight writes fail with 'invalid mode' — both
-- writers are best-effort, so the fund snapshot itself is unaffected.
-- ============================================================

alter table public.extended_hours_history
  drop constraint if exists extended_hours_history_mode_check;
alter table public.extended_hours_history
  add constraint extended_hours_history_mode_check
  check (mode in ('pre', 'post', 'overnight', 'regular'));

create or replace function public.record_extended_snapshot(p_mode text, p_change_pct numeric)
returns json
language plpgsql security definer set search_path = public, pg_temp as $$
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
end; $$;

revoke execute on function public.record_extended_snapshot(text, numeric) from public, anon;
grant  execute on function public.record_extended_snapshot(text, numeric) to authenticated;

create or replace function public.record_session_minute(
  p_secret text,
  p_mode text,
  p_change_pct numeric
)
returns json
language plpgsql security definer set search_path = public, pg_temp as $$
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
end; $$;

revoke all on function public.record_session_minute(text, text, numeric) from public;
grant execute on function public.record_session_minute(text, text, numeric) to anon, authenticated;
