-- ============================================================
-- Housekeeping for the two system tables the every-minute cron
-- feeds. Neither is ever cleaned on its own, and on the Free plan
-- the whole database is capped at 500 MB:
--
--   cron.job_run_details  pg_cron logs one row per job run and never
--                         deletes any (about 1 450 rows a day here).
--   net._http_response    pg_net drops a response after 6 hours, but the
--                         space it held is never reused: the writes come
--                         from the extension's background worker and
--                         never reach the statistics autovacuum watches,
--                         so the table has never been vacuumed.
--
-- Measured 2026-12-09: 70 MB + 92 MB of a 237 MB database, growing by
-- about 46 MB a month — the cap was roughly six months away, and a
-- database past it goes read-only.
--
-- Three nightly jobs keep both tables small for good. Each command is
-- ONE statement on purpose: pg_cron sends a job's command as a single
-- query, and VACUUM refuses to run inside a multi-statement string.
-- Plain VACUUM (not FULL) is enough from here on — it hands the freed
-- space back to the table, so neither one grows again — and it never
-- blocks the cron scheduler's own writes to its log.
--
-- Run ONCE by hand after applying, each as its own statement, to give
-- the space already lost back to the database (VACUUM cannot run inside
-- the migration's transaction):
--   vacuum full cron.job_run_details;
--   vacuum full net._http_response;
-- Both hold a few thousand rows by then, so the exclusive lock each one
-- takes lasts well under a second.
--
-- cron.schedule() with a job name replaces a same-named job, so this
-- file is safe to run again. The jobs run as the role that applies it
-- (postgres), which holds DELETE and MAINTAIN on both tables.
-- ============================================================

-- A week of run history is plenty to see what failed and when.
select cron.schedule(
  'irf-prune-cron-log',
  '17 2 * * *',
  $job$delete from cron.job_run_details where end_time < now() - interval '7 days'$job$
);

select cron.schedule(
  'irf-vacuum-cron-log',
  '27 2 * * *',
  'vacuum cron.job_run_details'
);

select cron.schedule(
  'irf-vacuum-http-responses',
  '37 2 * * *',
  'vacuum net._http_response'
);

-- The first prune, now, so the one-time VACUUM FULL above has something
-- to give back straight away.
delete from cron.job_run_details where end_time < now() - interval '7 days';
