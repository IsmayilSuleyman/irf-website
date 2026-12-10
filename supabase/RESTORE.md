# Backup and restore

The Supabase project is on the Free plan, which has no managed backups. This
file is the whole recovery plan: what is saved, where, how to check it, and
how to get the database back.

## What exists

| Piece | What it is |
|---|---|
| `supabase/schema_baseline.sql` | The whole schema as one script: tables, constraints, indexes, functions, triggers, policies, grants, the storage bucket row and the pg_cron jobs. Generated from the live catalog by `private.schema_baseline()`, not written by hand. No rows, no secret values. |
| Daily backup | pg_cron job `irf-backup` calls `/api/backup` at 01:10, 03:10 and 05:10 UTC. The first run of the day that succeeds stores three files outside Supabase; the later firings see that and return at once, so they are free retries. |
| `schema.sql` (in every backup) | `private.schema_baseline()` as of that night. Always at least as new as the file in this repository. |
| `data.sql` (in every backup) | A restore script: every row of every table that cannot be recreated, parents before children, one statement per line. |
| `manifest.json` (in every backup) | When it was taken, rows per table, what was left out, and a SHA-256 of the two scripts. |

**In the backup:** every table in `public` and `private` that is not marked as
skipped, plus the logins: `auth.users` and `auth.identities` with a fixed
column list (email, password hash, names, ban/delete state, the Google
identity). One-time tokens and sessions are not exported, so after a restore
everyone signs in again with the password or Google account they already have.

**Not in the backup, on purpose:**

- `public.fund_minute_snapshots` and `public.extended_hours_history`: refilled
  every minute and pruned on their own. The charts built from them start empty
  after a restore and fill up again.
- `private.app_secrets` and the Vault: secrets never leave the database. Their
  values are also in the Vercel environment (see "Secrets" below).
- `private.backup_runs`: the backup's own log.
- The files in the `news` storage bucket (the pictures of news posts). The
  rows that point at them are restored; the pictures have to be uploaded again.
- Everything Supabase manages itself (sessions, storage metadata, cron history).
- The Google Sheets. They are the source of the portfolio and bank figures and
  have their own version history in Google Drive.

A table is skipped when its comment starts with `backup: skip`. A table added
later is backed up without anyone touching the backup code; to leave one out,
its migration says so:

```sql
comment on table public.some_cache is 'backup: skip. Why it can be rebuilt.';
```

## How a failure shows itself

- The backup run fails (the export, the destination, the token): the failure
  is logged in `private.backup_runs`. On the third failure in a row, or when
  the last good backup is more than 30 hours old, the admin gets a bell entry
  and a push, "Ehtiyat nüsxə alınmadı", at most once in 20 hours, with the
  reason in the text.
- The job stops firing, or its bearer no longer matches (the route answers
  401 and says nothing, on purpose): the daily Vercel cron
  `/api/payment-reminders` asks `backup_watchdog` and sends "Ehtiyat nüsxə
  işləmir" once a day while nothing has been logged for 50 hours.

## Check that backups arrive

```sql
select run_at, ok, detail from private.backup_runs order by id desc limit 10;
```

One `ok = true` row per day is the healthy state. The `detail` of a good run
says how many rows went where.

<!-- DESTINATION: where the files are and how to open them -->

## Run a backup now

In the Supabase SQL editor (the bearer never leaves the database):

```sql
select net.http_get(
  url := 'https://ismayilrifahfondu-six.vercel.app/api/backup?force=1',
  headers := jsonb_build_object('Authorization',
    'Bearer ' || (select decrypted_secret from vault.decrypted_secrets
                  where name = 'backup-cron-bearer')),
  timeout_milliseconds := 60000);
```

Half a minute later, read the result with the query from "Check that backups
arrive". `?force=1` makes a backup even when today already has one.

## Restore, case 1: rows or a table were deleted, the project is alive

`data.sql` only adds rows whose key is missing. It never overwrites or deletes
anything, and it switches the notification triggers off while it loads, so
restored trades do not notify anyone a second time. It runs in one
transaction: if anything fails, nothing is loaded.

1. Take the backup from the last night before the damage.
2. Open `data.sql` in an editor. Each statement is one line. Delete the lines
   of the tables you do not want to touch: those starting with
   `with ins as (insert into <table>` or
   `insert into pg_temp._irf_restore_log values ('<table>'`. Leave every other
   line as it is. (Running the whole file is also safe, but it brings back rows
   that were deleted on purpose since that night: dismissed notifications,
   removed reminders, rejected registrations.)
3. If the table itself was dropped, recreate it first: `schema.sql` has its
   `create table`, constraints, indexes, policies and grants. Search the file
   for `public.<table>` and run those statements.
4. Run the edited script in the SQL editor. The result lists each table with
   `rows_in_backup` and `rows_inserted`.
5. A foreign-key error means the rows need a parent that is also missing:
   keep the parent table's lines too and run it again.

## Restore, case 2: the project is gone

1. **New project.** Create a Supabase project (Postgres 17, the same region as
   before if possible). Do not create users or tables in it.
2. **Schema.** Run `schema.sql` from the newest backup, once, on the empty
   project. If no backup can be reached, use `supabase/schema_baseline.sql`
   from this repository and then apply the migration files that were added
   after its last commit. Do not replay the older migration files on top of
   it: everything they did is already in the script.
   - If `create event trigger` is refused, skip that one statement. It only
     switches row level security on for tables created later; the tables in
     the script get it explicitly.
   - The script schedules the cron jobs. They start firing at once and fail
     harmlessly until step 4 and step 5 are done.
3. **Data.** Run `data.sql` from the same backup, as one script. The result
   must show `rows_inserted` equal to `rows_in_backup` for every table. If the
   SQL editor refuses the size, use `psql` with the project's connection
   string: `psql "<connection string>" -v ON_ERROR_STOP=1 -f data.sql`.
4. **Secrets.** The last lines of `schema.sql` name them; none of the values
   is in any backup.

   ```sql
   -- New random values: only the database knows and checks these two.
   select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'),
     'minute-cron-bearer', 'Bearer for the minutely fund snapshot cron');
   select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'),
     'backup-cron-bearer', 'Bearer for the daily backup cron');
   -- Where the backup goes (see "The backup destination").
   select vault.create_secret('<destination json>',
     'backup-destination', 'Where /api/backup writes; see supabase/RESTORE.md');
   -- Must equal the Vercel environment variables of the same names.
   insert into private.app_secrets (name, value) values
     ('payment_reminder_secret', '<PAYMENT_REMINDER_SECRET from Vercel>'),
     ('market_refresh_secret',   '<MARKET_REFRESH_SECRET from Vercel>');
   ```
5. **Point the site at the new project.** In Vercel set
   `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` to the new
   project's URL and publishable key, then redeploy. If the site's address
   changed, re-schedule the cron jobs with the new URL (the `cron.schedule`
   statements at the end of `schema.sql`).
6. **Settings that live in the Supabase dashboard, not in SQL.** Set them
   again by hand, the same as in the old project: Authentication → sign-up
   and e-mail settings, the Google provider (client id and secret; the new
   project has a new callback URL, which must be added in the Google Cloud
   console), Site URL and redirect URLs.
7. **Check.** Sign in. Open the dashboard, the bank and the market. Then:

   ```sql
   select jobname, status, return_message, start_time
   from cron.job_run_details d join cron.job j using (jobid)
   order by start_time desc limit 10;
   ```

   Run a backup now (above): the watchdog reports "Ehtiyat nüsxə işləmir"
   every day until the rebuilt project has made its first one.

## The backup destination

<!-- DESTINATION: format of the Vault secret, how to make the token, how to rotate it -->

To change where backups go, or to replace the token, change the Vault secret.
No deploy is needed; the route reads it on every run.

```sql
select vault.update_secret(
  (select id from vault.secrets where name = 'backup-destination'),
  '<destination json>');
```

## Keep the baseline in the repository current

The nightly `schema.sql` is always current, so nothing breaks when this is
forgotten. To refresh the file in the repository after a schema change, run

```sql
select private.schema_baseline();
```

and save the result as `supabase/schema_baseline.sql` (UTF-8, LF line
endings). The output has no timestamps and a fixed order, so `git diff` shows
exactly what changed in production, including changes made by hand.

To see whether the committed file still matches production without copying
anything, compare two checksums. In the SQL editor:

```sql
select md5(private.schema_baseline());
```

On the computer, in the repository folder (`.gitattributes` keeps this file
on LF line endings, so the bytes are the same as in the database):

```powershell
certutil -hashfile supabase\schema_baseline.sql MD5
```

## What was tested, and what was not

Tested on 2026-12-10, on a local Postgres (PGlite, the WebAssembly build)
with stand-ins for what Supabase provides (`auth`, `storage`, `vault`, `cron`,
`net`) and with synthetic data only. No production row was read for a test.

- `schema_baseline.sql` runs on an empty database without an error, and
  generating the schema again from that rebuilt database gives the same text
  back, line for line (apart from the extension, Vault and secret-name lines,
  which describe the environment).
- Backup → restore: 25 tables and 6,865 synthetic rows, with text chosen to
  break quoting (quotes, backslashes, dollar-quote markers, line breaks,
  emoji, Azerbaijani letters), 21-digit decimals, nulls and JSON. After
  restoring into a second empty database every table had the same checksum
  as its source. Sequences continued past the highest id. Triggers stayed
  silent during the load and were on again afterwards.
- Running the script a second time inserted nothing. After deleting rows, a
  whole table and a user (with the rows that cascade from it), running it
  again brought exactly those back.
- A target that silently drops rows, and a target with an older schema, both
  made the script fail and left nothing behind.
- The secret gates (a wrong bearer is refused; the anonymous role cannot reach
  the private functions or the run log), the once-a-day rule, the rules for
  when a failure notifies, and the watchdog.

Not tested:

- A rebuild on a real, second Supabase project. So these are untested there:
  creating the extensions, the trigger on `auth.users`, the event trigger,
  the size limit of the SQL editor, and whether Supabase Auth accepts the
  restored logins (password and Google).
- Restoring a real production backup. A real backup is checked by its row
  counts and checksums, not by loading it somewhere.
- The pictures in the `news` bucket are not backed up at all.

The safest way to close the first gap is a rehearsal: create a throwaway
Supabase project, follow "case 2" up to step 3, sign in once, delete the
project.
