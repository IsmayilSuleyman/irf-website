import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  buildBackupFiles,
  parseDestination,
  pushAdminNotice,
  storeBackup,
  type BackupExport,
} from "@/lib/backup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Daily database backup, called by the Supabase pg_cron job `irf-backup`
// (three firings a night; once one has succeeded the others return early).
// The bearer the cron sends is forwarded to backup_export together with
// PAYMENT_REMINDER_SECRET from this environment. The database checks both —
// it is the single gatekeeper — and only then answers with the backup itself
// plus where to put it. So the bearer can start a run but cannot download
// anything: this route answers with a status line, never with data, and the
// export needs the second key that the bearer's holder does not have.
// Where the backup goes is a Vault secret, so moving it is not a deploy.
//
// ?force=1 makes a second backup on a day that already has one.
export async function GET(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const bearer = auth.startsWith("Bearer ") ? auth.slice(7) : "";

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  }

  const force = new URL(req.url).searchParams.get("force") === "1";
  const { data, error } = await supabase.rpc("backup_export", {
    p_secret: bearer,
    p_app_secret: process.env.PAYMENT_REMINDER_SECRET ?? "",
    p_force: force,
  });
  if (error) {
    // A wrong or missing bearer gets an answer and nothing else: logging a
    // failed run or pushing here would let anyone on the internet ring the
    // admin's phone. A backup job whose bearer stopped matching is caught by
    // the watchdog in /api/payment-reminders instead.
    if (error.code === "42501") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return fail(supabase, bearer, `export: ${error.message}`);
  }

  const exp = (data ?? {}) as BackupExport;
  if (exp.skip) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      last_ok_at: exp.last_ok_at ?? null,
    });
  }

  let where: string;
  let summary: ReturnType<typeof buildBackupFiles>["summary"];
  try {
    const built = buildBackupFiles(exp);
    summary = built.summary;
    where = await storeBackup(
      parseDestination(exp.destination),
      built.files,
      built.summary,
    );
  } catch (err) {
    return fail(supabase, bearer, err instanceof Error ? err.message : String(err));
  }

  // A warning means the copy is stored but something in it is degraded (a
  // login column Supabase dropped, a foreign-key cycle); it stays visible in
  // the run log and in the backup's commit message.
  const warned = summary.warnings.length
    ? `; WARNINGS: ${summary.warnings.join("; ")}`
    : "";
  const { error: logError } = await supabase.rpc("backup_report", {
    p_secret: bearer,
    p_ok: true,
    p_detail: `${summary.rows} rows, ${summary.tables} tables, ${summary.bytes} bytes -> ${where}${warned}`.slice(0, 500),
  });
  if (logError) {
    // The copy is stored; only its log line is missing, so the next firing
    // backs up once more.
    console.error("[backup] stored, but the run could not be logged:", logError);
  }
  return NextResponse.json({ ok: true, ...summary, where, logged: !logError });
}

// A failed run is logged in the database, which decides whether the admin
// should hear about it (see backup_report) and writes the bell entry; the
// push with the same text goes out from here.
async function fail(supabase: SupabaseClient, bearer: string, reason: string) {
  const detail = reason.slice(0, 500);
  console.error("[backup] failed:", detail);
  const { data, error } = await supabase.rpc("backup_report", {
    p_secret: bearer,
    p_ok: false,
    p_detail: detail,
  });
  const res = (data ?? {}) as { notify?: boolean; title?: string; body?: string };
  const notified = !error && res.notify === true;
  const pushed =
    notified && res.title && res.body
      ? await pushAdminNotice(supabase, res.title, res.body)
      : false;
  return NextResponse.json(
    { ok: false, error: detail, notified, pushed },
    { status: 500 },
  );
}
