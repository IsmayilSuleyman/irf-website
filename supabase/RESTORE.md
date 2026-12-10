# Backup and restore

The Supabase project is on the Free plan, which has no managed backups. This
file is the whole recovery plan: what is saved, where, how to check it, and
how to get the database back.

## What exists

| Piece | What it is |
|---|---|
| `supabase/schema_baseline.sql` | The whole schema as one script: tables, constraints, indexes, functions, triggers, policies, grants, the storage bucket row and the pg_cron jobs. Generated from the live catalog by `private.schema_baseline()`, not written by hand. No rows, no secret values. |
| Daily backup | pg_cron job `irf-backup` calls `/api/backup` at 01:10, 03:10 and 05:10 UTC. The first run of the day that succeeds commits three files to a private GitHub repository (see "The backup destination"); the later firings see that and return at once, so they are free retries. |
| `schema.sql` (in every backup) | `private.schema_baseline()` as of that night. Always at least as new as the file in this repository. |
| `data.sql` (in every backup) | A restore script: every row of every table that cannot be recreated, parents before children, one statement per line. |
| `manifest.json` (in every backup) | When it was taken, rows per table, what was left out, and a SHA-256 of the two scripts. |

**In the backup:** every table in `public` and `private` that is not marked as
skipped, plus the logins: `auth.users` and `auth.identities` with a fixed
column list (e-mail, names, ban/delete state, the Google identity).

**Not in the backup, on purpose:**

- Password hashes, one-time tokens and sessions. A restored login has no
  password: Google sign-in works as before, and a password is set again by
  hand (case 2, step 7). This was chosen so that a copy of the backup holds
  nothing that can be cracked.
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
  the last good backup is more than 30 hours old, or when no backup has ever
  succeeded, the admin gets a bell entry and a push, "Ehtiyat nüsxə
  alınmadı", at most once in 20 hours, with the reason in the text. A single
  failure that the next firing repairs stays silent.
- The job stops firing, or its bearer no longer matches (the route answers
  401 and says nothing, on purpose): the daily Vercel cron
  `/api/payment-reminders` asks `backup_watchdog` and sends "Ehtiyat nüsxə
  işləmir" once a day while nothing has been logged for 50 hours.

## Check that backups arrive

```sql
select run_at, ok, detail from private.backup_runs order by id desc limit 10;
```

One `ok = true` row per day is the healthy state. The `detail` of a good run
says how many rows went where. If it ends in `WARNINGS: ...`, the backup was
stored but something in it is degraded (for example a login column that a
Supabase upgrade removed); the same warning is in that night's commit message
and in `manifest.json`.

The files themselves are in the private GitHub repository named in the Vault
secret. Its name is not written here, because this repository is public:

```sql
select decrypted_secret::jsonb ->> 'repo' as backup_repository
from vault.decrypted_secrets where name = 'backup-destination';
```

Its newest commit is last night's backup; the commit message says when it was
taken and how many rows it holds. Every earlier night is an earlier commit:
open the list of commits, pick a night, choose "Browse files" and download
`data.sql` and `schema.sql` from there.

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
   line as it is. (Running the whole file is also safe, but it also brings
   back every row that was deleted on purpose since that night.)
3. If the table itself was dropped, recreate it first: `schema.sql` has its
   `create table`, constraints, indexes, policies and grants. Search the file
   for `public.<table>` and run those statements.
4. Run the edited script in the SQL editor. The result lists each table with
   `rows_in_backup` and `rows_inserted`.
5. A foreign-key error means the rows need a parent that is also missing:
   keep the parent table's lines too and run it again.
6. A login that is restored this way comes back without a password. Set one
   as in case 2, step 7.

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
   -- Must equal the Vercel environment variables of the same names.
   insert into private.app_secrets (name, value) values
     ('payment_reminder_secret', '<PAYMENT_REMINDER_SECRET from Vercel>'),
     ('market_refresh_secret',   '<MARKET_REFRESH_SECRET from Vercel>');
   ```

   The third Vault secret, `backup-destination`, says where the backup goes:
   run the statement in "The backup destination", step 3. The old token still
   works if you kept it; otherwise make a new one there.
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
7. **Passwords.** The backup holds no password hashes, so nobody's password
   works yet. Whoever signs in with Google is not affected. For each of the
   others, starting with yourself, set a password in the SQL editor and pass
   it on privately:

   ```sql
   update auth.users
   set encrypted_password = extensions.crypt('<new password>', extensions.gen_salt('bf', 10))
   where email = '<their e-mail>';
   ```
8. **Check.** Sign in. Open the dashboard, the bank and the market. Then:

   ```sql
   select jobname, status, return_message, start_time
   from cron.job_run_details d join cron.job j using (jobid)
   order by start_time desc limit 10;
   ```

   Run a backup now (above): the watchdog reports "Ehtiyat nüsxə işləmir"
   every day until the rebuilt project has made its first one.

## The backup destination

Backups go to a private GitHub repository, separate from this (public) one.
Every night is one commit that replaces `schema.sql`, `data.sql` and
`manifest.json` at its root, so the history of that repository is the history
of the database. `/api/backup` checks on every run that the repository is
private and refuses to write if it is not.

Where to write, and the token that allows it, are one Vault secret named
`backup-destination`. It exists only in the database: not in Vercel, not in
this repository.

Who can get a backup out of the database: nobody with one secret alone.
`/api/backup` answers with a status line, never with data. The database hands
the backup (and the token above) to the route only when two secrets arrive
together: the cron job's bearer, which exists only in the Vault, and
`PAYMENT_REMINDER_SECRET`, which exists in Vercel and in
`private.app_secrets`. The bearer by itself can start a run and nothing else.

Set it up (once; again only if the token is lost or the repository is
replaced):

1. On GitHub, create a repository. Visibility: **Private**. Add a README file
   while creating it: the backup needs a `main` branch to commit to.
2. Create a fine-grained personal access token (GitHub → Settings → Developer
   settings → Personal access tokens → Fine-grained tokens):
   - Repository access: **Only select repositories**, and select the backup
     repository alone.
   - Repository permissions: **Contents: Read and write**. Nothing else.
   - Expiration: **No expiration**. GitHub deletes a token that has not been
     used for a year; the nightly backup uses this one every day.
3. Store both in the Vault, in the Supabase SQL editor. Replace
   `OWNER/REPOSITORY` and `TOKEN` with your own and leave every other
   character, the quotes included, as it is. The result looks like
   `"repo":"someone/site-backups"` and `"token":"github_pat_11AB..."`:

   ```sql
   select vault.create_secret(
     '{"kind":"github","repo":"OWNER/REPOSITORY","branch":"main","token":"TOKEN"}',
     'backup-destination', 'Where /api/backup writes; see supabase/RESTORE.md');
   ```

4. Make a backup at once ("Run a backup now") and read its line in the log.
   That is the only real test of the three steps above.

To replace the token, or to point the backup at another repository, change
the secret. No deploy is needed; the route reads it on every run.

```sql
select vault.update_secret(
  (select id from vault.secrets where name = 'backup-destination'),
  '{"kind":"github","repo":"OWNER/REPOSITORY","branch":"main","token":"TOKEN"}');
```

What the reason in a failure notice means:

| Reason | What to do |
|---|---|
| `HTTP 401 Bad credentials` | The token was deleted, has expired or was mistyped. Make a new one (step 2) and update the secret. |
| `HTTP 404 Not Found` | The repository name in the secret is wrong, or the token was not given access to that repository. |
| `HTTP 403 Resource not accessible by personal access token` | The token lacks "Contents: Read and write". |
| `HTTP 409 Git Repository is empty` | The repository has no first commit. Add a README file to it on GitHub. |
| `HTTP 500`, `502` or `503`, `GitHub could not be reached`, `no answer within 20 s` | GitHub or the network had a bad moment. Nothing to do: the next firing tries again. If it goes on for days, look at githubstatus.com. |
| `the repository is not private` | Make it private again. While it was public, anyone could have copied it. |
| `the Vault secret 'backup-destination' is not set` | Step 3. |
| `PAYMENT_REMINDER_SECRET in Vercel is missing or differs ...` | The Vercel variable and the row `payment_reminder_secret` in `private.app_secrets` must hold the same value (case 2, step 4). Until they do, the nightly price record, the payment reminders and the pushes are broken too, so this one arrives in the bell only. |
| `export: ...` | The database could not build the backup. `select private.backup_data() ->> 'rows';` in the SQL editor raises the same error with its full text. |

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
- The recipe of case 1: the script cut down to one table loaded that table
  alone and notified nobody; with the parent rows missing as well it stopped
  with a foreign-key error and loaded nothing.
- The secret gates (a wrong bearer is refused; the right bearer without the
  second secret gets a reason and no data; the anonymous role cannot reach
  the private functions or the run log), the once-a-day rule, the rules for
  when a failure notifies, and the watchdog.
- No password hash and no one-time token is in the script; a restored login
  has an empty password, and the statement of case 2, step 7 gives it a
  bcrypt hash that verifies (checked with pgcrypto, not with Supabase Auth).
- The GitHub destination, against an in-memory stand-in for the GitHub API
  (`tests/backup.test.ts`): the three files land in one commit on top of the
  earlier ones. A public repository, a refused token, an empty repository, a
  file stored differently from what was sent and a time-out each fail with a
  reason, never show the token, and leave the last good backup in place.

Seen in production on 2026-12-10:

- Both migrations are installed, byte for byte the files in this repository
  (checksums of the recorded migrations and of every function body).
- The export ran once on the real data and was checked by its counts only:
  25 tables, 1,252 rows, 0.3 MB, a quarter of a second, no warnings, no
  password hash in it.
- `supabase/schema_baseline.sql` was captured again afterwards. Against the
  capture from before the migrations it differs by the backup objects and
  nothing else.
- The first live backup, started by hand with the statement of "Run a backup
  now": the deployed route, both keys, the export, the real GitHub API with
  the real token, the check that the repository is private, the commit and
  the read-back. 25 tables, 1,253 rows, 0.5 MB, eight seconds, one commit in
  the private repository, logged as a good run.
- The failure notice, unplanned: the attempt before that one got "503 No
  server is currently available" from GitHub on its first call. It was logged
  as failed and, because no backup had succeeded yet, the bell entry was
  written and the push was sent at once. The next attempt, 40 seconds later,
  is the backup above.
- The job `irf-backup` was scheduled after that, and the baseline captured
  once more: it differs from the capture before it by that job, by the name
  of the destination secret and by nothing else.

Not tested:

- pg_cron firing `irf-backup` by itself. As of this writing the job is
  scheduled and has not fired yet; the backup above went through the same
  pg_net call, started by hand. "Check that backups arrive" shows it from the
  first night on.
- The watchdog's notice, "Ehtiyat nüsxə işləmir", outside the local tests.
- A rebuild on a real, second Supabase project. So these are untested there:
  creating the extensions, the trigger on `auth.users`, the event trigger,
  the size limit of the SQL editor, and whether Supabase Auth accepts the
  restored logins (Google, and a password set as in step 7).
- Restoring a real production backup. A real backup is checked by its row
  counts and checksums, not by loading it somewhere.
- The pictures in the `news` bucket are not backed up at all.

The safest way to close the second gap is a rehearsal: create a throwaway
Supabase project, follow case 2 (steps 1 to 3 and 7), sign in once from a
local copy of the site pointed at it, then delete the project.
