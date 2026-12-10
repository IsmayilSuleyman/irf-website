-- ============================================================
-- Daily data backup, database side.
--
-- The Supabase project is on the Free plan: no managed backups. A
-- pg_cron job calls GET /api/backup with a bearer from Vault; the
-- route forwards the bearer to backup_export() below and adds a
-- second secret from its own environment; the function checks both
-- (the database is the single gatekeeper, as for the minutely
-- snapshot, and the bearer alone downloads nothing) and hands back
--   * data_sql   — a restore script: plain inserts, parents before
--                  children, every row of every table that cannot
--                  be recreated;
--   * schema_sql — private.schema_baseline(), the schema that day;
--   * destination — where the route must put them (Vault secret
--                  'backup-destination', so the token is never in
--                  the repo or the Vercel environment).
-- Nothing is stored in this database except a small run log.
--
-- Which tables are skipped is declared on the table itself: a
-- table comment starting with 'backup: skip'. A table added later
-- is backed up unless its own migration says otherwise, so the
-- export never needs editing.
--
-- auth.users / auth.identities are exported with a fixed column
-- list (the login e-mail, the names, ban/delete state, the Google
-- identity) because sixteen tables carry user ids. Password hashes
-- are left out on purpose (the owner's decision, 2026-12-10): the
-- backup then holds nothing that could be cracked, and after a full
-- restore passwords are set again by hand while Google sign-in
-- keeps working. One-time tokens and sessions are left out too.
--
-- Live setup, applied once outside this migration (the job carries
-- the deployment URL; the bearer is generated inside the database
-- and never leaves it):
--   select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'),
--                              'backup-cron-bearer', 'Bearer for the daily backup cron');
--   -- a private GitHub repository and a token for it alone; typed by
--   -- the owner in the SQL editor, see supabase/RESTORE.md
--   select vault.create_secret(
--     '{"kind":"github","repo":"<owner>/<repository>","branch":"main","token":"<token>"}',
--     'backup-destination', 'Where /api/backup writes; see supabase/RESTORE.md');
--   select cron.schedule('irf-backup', '10 1,3,5 * * *', $cron$
--     select net.http_get(
--       url := 'https://<deployment>/api/backup',
--       headers := jsonb_build_object('Authorization',
--         'Bearer ' || (select decrypted_secret
--                        from vault.decrypted_secrets
--                        where name = 'backup-cron-bearer')),
--       timeout_milliseconds := 60000);
--   $cron$);
-- Three firings a day, one backup a day: once a run has succeeded
-- the later firings return early, so they are free retries.
-- ============================================================

create schema if not exists private;

comment on table public.fund_minute_snapshots is
  'backup: skip. Rewritten every minute and pruned after 45 days.';
comment on table public.extended_hours_history is
  'backup: skip. Rolling seven-day window, refilled every minute.';
comment on table private.app_secrets is
  'backup: skip. Secrets never leave the database; the values also live in the Vercel environment.';

-- One row per attempt. Trimmed by backup_report() to the last 200.
create table if not exists private.backup_runs (
  id        bigint generated always as identity primary key,
  run_at    timestamptz not null default now(),
  ok        boolean not null,
  detail    text,
  -- Set on the failed run that triggered a push, so a broken backup
  -- notifies once a day instead of on every attempt.
  notified  boolean not null default false
);
comment on table private.backup_runs is
  'backup: skip. The backup''s own run log.';

-- ------------------------------------------------------------
-- The restore script. STABLE on purpose: every query inside runs
-- on the snapshot of the calling statement, so the tables are
-- mutually consistent (a trade never references an order that the
-- same backup missed).
-- ------------------------------------------------------------
create or replace function private.backup_data()
returns jsonb
language plpgsql
stable
set search_path = ''
as $fn$
declare
  -- About this much JSON per insert statement, so one statement
  -- stays small enough to paste anywhere.
  c_chunk_chars constant int := 200000;
  c_users_cols constant text[] := array[
    'instance_id', 'id', 'aud', 'role', 'email',
    'email_confirmed_at', 'last_sign_in_at', 'raw_app_meta_data',
    'raw_user_meta_data', 'is_super_admin', 'created_at', 'updated_at',
    'banned_until', 'deleted_at', 'is_sso_user', 'is_anonymous'];
  -- Never exported: the password hash and the live one-time tokens.
  -- A restored login gets '' in their place, not NULL — Supabase
  -- Auth reads the token columns as plain strings and fails on NULL.
  -- An empty hash matches no password.
  c_users_blank constant text[] := array[
    'encrypted_password', 'confirmation_token', 'recovery_token',
    'email_change_token_new', 'email_change'];
  c_ident_cols constant text[] := array[
    'id', 'provider_id', 'user_id', 'identity_data', 'provider',
    'last_sign_in_at', 'created_at', 'updated_at'];

  v_oids     oid[]  := '{}';
  v_order    oid[]  := '{}';
  v_next     oid[];
  v_skipped  text[] := '{}';
  v_warn     text[] := '{}';
  v_inserts  text[] := '{}';
  v_setvals  text[] := '{}';
  v_trg_off  text[] := '{}';
  v_trg_on   text[] := '{}';
  v_chunk    int;
  v_tables   jsonb  := '[]'::jsonb;
  v_total    bigint := 0;
  v_oid      oid;
  v_fq       text;
  v_allow    text[];
  v_cols     text;
  v_ins_cols text;
  v_sel_cols text;
  v_always   boolean;
  v_orderby  text;
  v_missing  text;
  v_stmts    text[];
  v_rows     bigint;
  v_last     bigint;
  v_taken    text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  r          record;
begin
  -- 1. The tables: everything of ours that is not marked 'backup: skip'.
  for r in
    select c.oid, format('%I.%I', n.nspname, c.relname) as fq,
           coalesce(obj_description(c.oid, 'pg_class'), '') as note
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r' and not c.relispartition
      and n.nspname !~ '^pg_'
      and n.nspname not in (
        'information_schema', 'auth', 'cron', 'extensions', 'graphql',
        'graphql_public', 'net', 'pgbouncer', 'realtime', 'storage',
        'supabase_functions', 'supabase_migrations', 'vault', 'pgsodium',
        'pgsodium_masks', 'pgmq', 'pgtle', '_realtime', '_analytics')
      and not exists (select 1 from pg_depend d
                      where d.deptype = 'e' and d.classid = 'pg_class'::regclass
                        and d.objid = c.oid)
    order by format('%I.%I', n.nspname, c.relname) collate "C"
  loop
    if r.note like 'backup: skip%' then
      v_skipped := v_skipped || r.fq;
    else
      v_oids := v_oids || r.oid;
    end if;
  end loop;

  if to_regclass('auth.users') is null or to_regclass('auth.identities') is null then
    v_warn := v_warn || 'auth.users / auth.identities not found: no logins in this backup'::text;
  else
    v_oids := v_oids || 'auth.users'::regclass::oid || 'auth.identities'::regclass::oid;
  end if;

  -- 2. Parents before children: repeatedly take every table whose
  --    foreign-key parents (inside the set) are already placed.
  loop
    select array_agg(x.oid order by x.oid::regclass::text collate "C") into v_next
    from unnest(v_oids) as x(oid)
    where x.oid <> all (v_order)
      and not exists (
        select 1 from pg_constraint k
        where k.contype = 'f' and k.conrelid = x.oid and k.confrelid <> x.oid
          and k.confrelid = any (v_oids) and k.confrelid <> all (v_order));
    exit when v_next is null;
    v_order := v_order || v_next;
  end loop;
  select array_agg(x.oid order by x.oid::regclass::text collate "C") into v_next
  from unnest(v_oids) as x(oid) where x.oid <> all (v_order);
  if v_next is not null then
    v_warn := v_warn || ('foreign-key cycle, load order not guaranteed: '
      || (select string_agg(o::regclass::text, ', ') from unnest(v_next) o));
    v_order := v_order || v_next;
  end if;

  -- 3. One or more insert statements per table.
  foreach v_oid in array v_order loop
    v_fq := v_oid::regclass::text;
    v_allow := case v_fq when 'auth.users' then c_users_cols
                         when 'auth.identities' then c_ident_cols end;

    select string_agg(quote_ident(a.attname), ', ' order by a.attnum),
           coalesce(bool_or(a.attidentity = 'a'), false)
      into v_cols, v_always
    from pg_attribute a
    where a.attrelid = v_oid and a.attnum > 0 and not a.attisdropped
      and a.attgenerated = ''
      and (v_allow is null or a.attname = any (v_allow));

    if v_allow is not null then
      select string_agg(w, ', ') into v_missing
      from unnest(v_allow) w
      where not exists (select 1 from pg_attribute a
                        where a.attrelid = v_oid and a.attname = w
                          and a.attnum > 0 and not a.attisdropped);
      if v_missing is not null then
        v_warn := v_warn || (v_fq || ' no longer has: ' || v_missing);
      end if;
    end if;

    if v_cols is null then
      v_warn := v_warn || (v_fq || ' has no exportable columns');
      continue;
    end if;

    v_ins_cols := v_cols;
    v_sel_cols := v_cols;
    if v_fq = 'auth.users' then
      select v_cols || coalesce(', ' || string_agg(quote_ident(a.attname), ', ' order by a.attnum), ''),
             v_cols || coalesce(', ' || string_agg('''''', ', ' order by a.attnum), '')
        into v_ins_cols, v_sel_cols
      from pg_attribute a
      where a.attrelid = v_oid and a.attname = any (c_users_blank)
        and a.attnum > 0 and not a.attisdropped;
    end if;

    select string_agg(quote_ident(a.attname), ', ' order by k.ord) into v_orderby
    from pg_index i
    cross join lateral unnest(i.indkey) with ordinality k(attnum, ord)
    join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
    where i.indrelid = v_oid and i.indisprimary
      and (v_allow is null or a.attname = any (v_allow));
    v_orderby := coalesce(v_orderby, 'to_jsonb(x)::text');

    -- Rows that point at rows of their own table must arrive in one
    -- statement: the foreign key is checked when the statement ends.
    v_chunk := case when exists (select 1 from pg_constraint k
                                 where k.contype = 'f' and k.conrelid = v_oid
                                   and k.confrelid = v_oid)
                    then 2000000000 else c_chunk_chars end;

    execute format($q$
      select coalesce(array_agg(s.stmt order by s.chunk), '{}'),
             coalesce(sum(s.n), 0)::bigint
      from (
        select b.chunk, count(*) as n,
               %L || quote_literal('[' || string_agg(b.j, ',' order by b.rn) || ']')
                  || %L || count(*) || ', count(*) from ins;' as stmt
        from (
          select a.j, a.rn,
                 sum(length(a.j) + 1) over (order by a.rn) / %s as chunk
          from (
            select to_jsonb(x)::text as j, row_number() over (order by %s) as rn
            from (select %s from %s) x
          ) a
        ) b
        group by b.chunk
      ) s $q$,
      format('with ins as (insert into %s (%s)%s select %s from jsonb_populate_recordset(null::%s, ',
             v_fq, v_ins_cols,
             case when v_always then ' overriding system value' else '' end,
             v_sel_cols, v_fq),
      format('::jsonb) on conflict do nothing returning 1) insert into pg_temp._irf_restore_log select %L, ',
             v_fq),
      v_chunk, v_orderby, v_cols, v_fq)
    into v_stmts, v_rows;

    if v_rows = 0 then
      -- Still logged, so the final check proves the table exists.
      v_stmts := array[format('insert into pg_temp._irf_restore_log values (%L, 0, 0);', v_fq)];
    end if;
    v_inserts := v_inserts || v_stmts;
    v_tables := v_tables || jsonb_build_object('name', v_fq, 'rows', v_rows);
    v_total := v_total + v_rows;
  end loop;

  -- 4. Sequences continue where production left off.
  for r in
    select format('%I.%I', sn.nspname, sc.relname) as seq,
           d.refobjid::regclass::text as fq, a.attname
    from pg_depend d
    join pg_class sc on sc.oid = d.objid and sc.relkind = 'S'
    join pg_namespace sn on sn.oid = sc.relnamespace
    join pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
    where d.classid = 'pg_class'::regclass and d.refclassid = 'pg_class'::regclass
      and d.deptype in ('a', 'i') and d.refobjsubid > 0
      and d.refobjid = any (v_order)
      and sn.nspname <> 'auth'
    order by 1
  loop
    execute format('select last_value from %s', r.seq) into v_last;
    v_setvals := v_setvals || format(
      'select setval(%L, greatest(%s, (select coalesce(max(%I), 0) from %s), 1), true);',
      r.seq, v_last, r.attname, r.fq);
  end loop;

  -- 5. Our own triggers stay quiet while rows load (a restored trade
  --    must not notify anyone again), each one switched back to the
  --    mode it had. Supabase's tables are not ours to alter, and
  --    pin_full_name lets postgres through anyway.
  for r in
    select t.tgrelid::regclass::text as tbl, t.tgname, t.tgenabled
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where not t.tgisinternal and t.tgenabled <> 'D'
      and t.tgrelid = any (v_order) and n.nspname <> 'auth'
    order by t.tgrelid::regclass::text collate "C", t.tgname
  loop
    v_trg_off := v_trg_off || format('alter table %s disable trigger %I;', r.tbl, r.tgname);
    v_trg_on := v_trg_on || format('alter table %s enable %strigger %I;', r.tbl,
      case r.tgenabled when 'A' then 'always ' when 'R' then 'replica ' else '' end, r.tgname);
  end loop;

  return jsonb_build_object(
    'taken_at', v_taken,
    'rows', v_total,
    'statements', coalesce(array_length(v_inserts, 1), 0),
    'tables', v_tables,
    'skipped', to_jsonb(v_skipped),
    'warnings', to_jsonb(v_warn),
    'script',
      '-- İRF portal data backup. Format 1. Taken ' || v_taken || E'.\n'
      || format(E'-- %s tables, %s rows. Left out on purpose: %s.\n',
                jsonb_array_length(v_tables), v_total,
                coalesce(nullif(array_to_string(v_skipped, ', '), ''), 'nothing'))
      || E'-- To restore: run schema.sql on an empty database, then this whole file as one script.\n'
      || E'-- Steps and caveats: supabase/RESTORE.md in the site repository.\n'
      || E'-- A row whose key already exists is left as it is; nothing is overwritten or deleted.\n'
      || E'begin;\n'
      || E'drop table if exists pg_temp._irf_restore_log;\n'
      || E'create temp table _irf_restore_log (tbl text, expected bigint, inserted bigint);\n'
      || coalesce((select string_agg(s, E'\n') || E'\n' from unnest(v_trg_off) s), '')
      || coalesce((select string_agg(s, E'\n') || E'\n' from unnest(v_inserts) s), '')
      || coalesce((select string_agg(s, E'\n') || E'\n' from unnest(v_setvals) s), '')
      || coalesce((select string_agg(s, E'\n') || E'\n' from unnest(v_trg_on) s), '')
      || 'do $irf$ declare r record; n bigint; begin '
      || 'for r in select tbl, sum(expected) as e from pg_temp._irf_restore_log group by tbl loop '
      || 'execute format(''select count(*) from %s'', r.tbl) into n; '
      || 'if n < r.e then raise exception ''restore check failed: % holds % rows, the backup has %'', r.tbl, n, r.e; end if; '
      || E'end loop; end $irf$;\n'
      || E'commit;\n'
      || 'select tbl as "table", sum(expected) as rows_in_backup, sum(inserted) as rows_inserted '
      || E'from pg_temp._irf_restore_log group by tbl order by tbl;\n');
end;
$fn$;

revoke all on function private.backup_data() from public, anon, authenticated, service_role;

-- ------------------------------------------------------------
-- The gate: two keys.
-- p_secret must match the Vault secret 'backup-cron-bearer' (the
-- job's own bearer, not the minutely one). That proves the run was
-- asked for by this database, and nothing more.
-- p_app_secret must match private.app_secrets.payment_reminder_secret,
-- which the route adds from its own environment
-- (PAYMENT_REMINDER_SECRET). Only both together hand out the backup
-- and the destination's token: the bearer that travels from here to
-- the site cannot download the database on its own, and neither can
-- the secret that lives in Vercel.
-- A wrong bearer is refused like any stranger (42501, the route
-- stays silent). A right bearer with a wrong app secret is a
-- misconfiguration and says so, so that the run is logged and the
-- admin hears about it.
-- statement_timeout: PostgREST applies a function-level setting
-- before the call; anon's default is 3s.
-- ------------------------------------------------------------
create or replace function public.backup_export(
  p_secret text, p_app_secret text, p_force boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '30s'
as $fn$
declare
  v_expected text;
  v_app      text;
  v_last_ok  timestamptz;
  v_data     jsonb;
begin
  select decrypted_secret into v_expected
  from vault.decrypted_secrets where name = 'backup-cron-bearer';
  if v_expected is null or p_secret is null or p_secret <> v_expected then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  select value into v_app
  from private.app_secrets where name = 'payment_reminder_secret';
  if v_app is null or p_app_secret is null or p_app_secret <> v_app then
    raise exception 'PAYMENT_REMINDER_SECRET in Vercel is missing or differs from private.app_secrets.payment_reminder_secret';
  end if;

  select max(run_at) into v_last_ok from private.backup_runs where ok;
  if not coalesce(p_force, false)
     and v_last_ok is not null
     and (v_last_ok at time zone 'utc')::date = (now() at time zone 'utc')::date then
    return jsonb_build_object('skip', true, 'last_ok_at', v_last_ok);
  end if;

  v_data := private.backup_data();
  return jsonb_build_object(
    'skip', false,
    'format', 1,
    'taken_at', v_data -> 'taken_at',
    'db_bytes', pg_database_size(current_database()),
    'rows', v_data -> 'rows',
    'statements', v_data -> 'statements',
    'tables', v_data -> 'tables',
    'skipped', v_data -> 'skipped',
    'warnings', v_data -> 'warnings',
    'data_sql', v_data -> 'script',
    'schema_sql', private.schema_baseline(),
    'destination', (select decrypted_secret from vault.decrypted_secrets
                    where name = 'backup-destination'));
end;
$fn$;

-- ------------------------------------------------------------
-- The route reports how the run went. A failure answers whether
-- the admin should be told: when the backup is really behind
-- (third failure in a row, or nothing good for 30 hours, or never),
-- and at most once in 20 hours. A single failed attempt that the
-- next firing repairs stays silent. Telling = a bell entry written
-- here, plus the same text handed back for the route to push.
-- ------------------------------------------------------------
create or replace function public.backup_report(p_secret text, p_ok boolean, p_detail text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_expected text;
  v_id       bigint;
  v_last_ok  timestamptz;
  v_fails    int;
  v_notify   boolean;
  v_admin    uuid;
  v_title    constant text := 'Ehtiyat nüsxə alınmadı';
  v_body     text;
begin
  select decrypted_secret into v_expected
  from vault.decrypted_secrets where name = 'backup-cron-bearer';
  if v_expected is null or p_secret is null or p_secret <> v_expected then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  insert into private.backup_runs (ok, detail)
  values (coalesce(p_ok, false), left(p_detail, 2000))
  returning id into v_id;
  delete from private.backup_runs where id <= v_id - 200;

  select max(run_at) into v_last_ok from private.backup_runs where ok;
  if coalesce(p_ok, false) then
    return jsonb_build_object('notify', false, 'last_ok_at', v_last_ok);
  end if;

  select count(*) into v_fails from private.backup_runs
  where not ok and (v_last_ok is null or run_at > v_last_ok);
  v_notify := (v_last_ok is null or v_fails >= 3 or v_last_ok < now() - interval '30 hours')
    and not exists (select 1 from private.backup_runs
                    where notified and run_at > now() - interval '20 hours');
  if v_notify then
    update private.backup_runs set notified = true where id = v_id;
    v_body := format(
      'Verilənlər bazasının gündəlik ehtiyat nüsxəsi alınmadı. Son uğurlu nüsxə: %s. Səbəb: %s',
      coalesce(to_char(v_last_ok at time zone 'Asia/Baku', 'DD.MM.YYYY HH24:MI'), 'yoxdur'),
      left(coalesce(nullif(btrim(p_detail), ''), 'naməlum'), 300));
    v_admin := public.fund_admin_user_id();
    if v_admin is not null then
      insert into public.notifications (user_id, kind, title, body)
      values (v_admin, 'announcement', v_title, v_body);
    end if;
  end if;
  return jsonb_build_object('notify', v_notify, 'fails', v_fails, 'last_ok_at', v_last_ok,
                            'title', v_title, 'body', v_body);
end;
$fn$;

-- ------------------------------------------------------------
-- Watchdog, asked by the daily Vercel cron (/api/payment-reminders)
-- with its own secret: a second clock, so a backup job that stopped
-- firing — or whose bearer no longer matches, which the route cannot
-- report without becoming a spam button — is still noticed.
-- 'stale' = the irf-backup job exists and nothing at all was logged
-- for 50 hours, or ever (a project rebuilt from a backup starts
-- with the job and an empty log: it stays stale until its secrets
-- are in place and a run arrives).
-- ------------------------------------------------------------
-- When stale it writes one bell entry a day for the admin and hands
-- the text back for the caller to push.
create or replace function public.backup_watchdog(p_secret text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_secret  text;
  v_last    timestamptz;
  v_last_ok timestamptz;
  v_stale   boolean;
  v_admin   uuid;
  v_ins     uuid;
  v_title   constant text := 'Ehtiyat nüsxə işləmir';
  v_body    text;
begin
  select value into v_secret
  from private.app_secrets where name = 'payment_reminder_secret';
  if v_secret is null or p_secret is null or p_secret <> v_secret then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  select max(run_at), max(run_at) filter (where ok)
    into v_last, v_last_ok
  from private.backup_runs;
  v_stale := exists (select 1 from cron.job where jobname = 'irf-backup')
             and (v_last is null or v_last < now() - interval '50 hours');

  if v_stale then
    v_body := format(
      'Gündəlik ehtiyat nüsxə işi 2 gündən çoxdur nəticə yazmır. Son uğurlu nüsxə: %s. Təlimat: supabase/RESTORE.md.',
      coalesce(to_char(v_last_ok at time zone 'Asia/Baku', 'DD.MM.YYYY HH24:MI'), 'yoxdur'));
    v_admin := public.fund_admin_user_id();
    if v_admin is not null then
      insert into public.notifications (user_id, kind, title, body, dedupe_key)
      values (v_admin, 'announcement', v_title, v_body,
              'backup-stale:' || to_char(now() at time zone 'utc', 'YYYY-MM-DD'))
      on conflict (dedupe_key) do nothing
      returning id into v_ins;
    end if;
  end if;

  return jsonb_build_object(
    'stale', v_stale,
    'last_run_at', v_last,
    'last_ok_at', v_last_ok,
    'notify', v_ins is not null,
    'title', v_title,
    'body', v_body);
end;
$fn$;

revoke all on function public.backup_export(text, text, boolean) from public, anon, authenticated, service_role;
revoke all on function public.backup_report(text, boolean, text) from public, anon, authenticated, service_role;
revoke all on function public.backup_watchdog(text) from public, anon, authenticated, service_role;
-- The cron call carries no session, so the route reaches these as anon;
-- the secret is the gate.
grant execute on function public.backup_export(text, text, boolean) to anon, authenticated;
grant execute on function public.backup_report(text, boolean, text) to anon, authenticated;
grant execute on function public.backup_watchdog(text) to anon, authenticated;
