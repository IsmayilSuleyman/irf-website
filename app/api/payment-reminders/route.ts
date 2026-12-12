import { NextResponse } from "next/server";
import { rejectUnlessCron } from "@/lib/cronAuth";
import { createClient } from "@supabase/supabase-js";
import {
  getBankAccounts,
  isPaymentPaid,
  composeDebtReminderMessage,
} from "@/lib/bank";
import { sendPushAll, type StoredSub } from "@/lib/push";
import { pushAdminNotice } from "@/lib/backup";
import {
  previewBondPaymentReminders,
  syncBondPaymentReminders,
} from "@/lib/bondReminders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ActiveItem = { k: string; title: string; body: string };

// Today's calendar date in Asia/Baku as "YYYY-MM-DD" (en-CA yields ISO order).
function bakuTodayISO(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Baku" });
}

// Parse a "YYYY-MM-DD" date to UTC-midnight ms. Both due dates and "today" are
// pinned to UTC midnight so the day difference is a clean calendar-day count.
function isoToUtcMs(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function daysUntil(dueISO: string, todayISO: string): number | null {
  const due = isoToUtcMs(dueISO);
  const today = isoToUtcMs(todayISO);
  if (due == null || today == null) return null;
  return Math.round((due - today) / 86_400_000);
}

type SyncResult = {
  linked?: boolean;
  active?: number;
  deleted?: number;
  new?: string[];
  unread?: number;
  subs?: StoredSub[];
};

export async function GET(req: Request) {
  // Same Bearer guard as /api/record-price; 401 too when CRON_SECRET is unset.
  const denied = rejectUnlessCron(req);
  if (denied) return denied;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const secret = process.env.PAYMENT_REMINDER_SECRET;

  if (!url || !anon) {
    return NextResponse.json(
      { error: "Supabase environment variables are not configured." },
      { status: 503 },
    );
  }
  if (!secret) {
    return NextResponse.json(
      { error: "PAYMENT_REMINDER_SECRET is not configured." },
      { status: 503 },
    );
  }

  let accounts;
  try {
    accounts = await getBankAccounts();
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }

  // ?dryRun=1 runs the full pipeline (live Sheet read + message composition) but
  // performs no writes. ?today=YYYY-MM-DD (dry-run only) simulates a run date.
  const params = new URL(req.url).searchParams;
  const dryRun = params.get("dryRun") === "1";
  const overrideToday = dryRun ? params.get("today") : null;
  const todayISO =
    overrideToday && /^\d{4}-\d{2}-\d{2}$/.test(overrideToday)
      ? overrideToday
      : bakuTodayISO();
  const supabase = createClient(url, anon);

  const preview: Array<{ name: string; active: ActiveItem[] }> = [];
  let synced = 0;
  let active = 0;
  let deleted = 0;
  let skipped = 0;
  let pushed = 0;
  const errors: string[] = [];

  for (const account of accounts) {
    if (account.paymentSchedule.length === 0) continue;

    // Reminders run daily for every unpaid installment from a week out until it
    // is paid (incl. the due date and while overdue). > 7 days away → not yet.
    const items: ActiveItem[] = [];
    for (const item of account.paymentSchedule) {
      if (isPaymentPaid(item.status)) continue;

      const days = daysUntil(item.date, todayISO);
      if (days == null || days > 7) continue;

      const msg = composeDebtReminderMessage(account.name, item);
      if (!msg) continue;

      items.push({ k: `pay:${item.date}`, title: msg.title, body: msg.body });
    }

    if (dryRun) {
      if (items.length > 0) preview.push({ name: account.name, active: items });
      continue;
    }

    // Reconcile: upsert the active reminders and delete any now-paid ones.
    const { data, error } = await supabase.rpc("sync_payment_notifications", {
      p_name: account.name,
      p_items: items,
      p_secret: secret,
    });

    if (error) {
      errors.push(`${account.name}: ${error.message}`);
      continue;
    }

    const res = (data ?? {}) as SyncResult;
    if (res.linked) {
      synced += 1;
      active += res.active ?? 0;
      deleted += res.deleted ?? 0;

      // Push a banner only for reminders that were newly inserted this run
      // (not the daily refresh of one already showing).
      const newKeys = res.new ?? [];
      const subs = res.subs ?? [];
      if (newKeys.length > 0 && subs.length > 0) {
        for (const key of newKeys) {
          const item = items.find((i) => i.k === key);
          if (!item) continue;
          pushed += 1;
          await sendPushAll(subs, {
            title: item.title,
            body: item.body,
            url: "/bank",
            unread: res.unread,
            tag: "irf-payment",
          });
        }
      }
    } else {
      skipped += 1;
    }
  }

  // Personal debt reminders ride the same daily run: one RPC reconciles
  // every user's bell (their own kind, so the bank sync above can't touch
  // these) and hands back web-push payloads for newly-due entries.
  let personalActive = 0;
  let personalDeleted = 0;
  let personalPushed = 0;
  if (!dryRun) {
    const { data: pd, error: pdError } = await supabase.rpc(
      "sync_personal_debt_reminders",
      { p_secret: secret },
    );
    if (pdError) {
      errors.push(`personal-debts: ${pdError.message}`);
    } else {
      const res = (pd ?? {}) as {
        active?: number;
        deleted?: number;
        pushes?: Array<{
          subs?: StoredSub[];
          title?: string;
          body?: string;
          unread?: number;
        }>;
      };
      personalActive = res.active ?? 0;
      personalDeleted = res.deleted ?? 0;
      for (const push of res.pushes ?? []) {
        if (!push.subs || push.subs.length === 0 || !push.title || !push.body) {
          continue;
        }
        personalPushed += 1;
        await sendPushAll(push.subs, {
          title: push.title,
          body: push.body,
          url: "/bank#xatirlatmalar",
          unread: push.unread,
          tag: "irf-personal-debt",
        });
      }
    }
  }

  // The bank's own obligations: istiqraz coupons / nominal it owes and has
  // not recorded yet go to the admin's bell + push (their own kind, so the
  // syncs above can't touch them). A dry run previews them for the same
  // (possibly simulated) date; a live run reconciles and pushes the newly
  // due ones. `missing` = the reminder functions are not in this database
  // yet — nothing to do, not an error.
  let bondActive = 0;
  let bondDeleted = 0;
  let bondPushed = 0;
  let bondPreview: unknown[] | null = null;
  if (dryRun) {
    const res = await previewBondPaymentReminders(supabase, secret, todayISO);
    if (res.error) errors.push(`bond-reminders: ${res.error}`);
    bondPreview = res.preview;
  } else {
    const res = await syncBondPaymentReminders(supabase, secret);
    if (res.error) errors.push(`bond-reminders: ${res.error}`);
    bondActive = res.active;
    bondDeleted = res.deleted;
    bondPushed = res.pushed;
  }

  // Backup watchdog. The database backup is driven by pg_cron; this daily
  // Vercel cron is a second, independent clock that notices when that job
  // has gone quiet (stopped firing, or its bearer no longer matches — which
  // /api/backup cannot report itself). The database writes the bell entry,
  // at most one a day, and hands back the text to push.
  let backupStale: boolean | null = null;
  if (!dryRun) {
    const { data: bw, error: bwError } = await supabase.rpc("backup_watchdog", {
      p_secret: secret,
    });
    if (bwError) {
      // PGRST202: the function is not in this database (yet) — nothing to watch.
      if (bwError.code !== "PGRST202") {
        errors.push(`backup-watchdog: ${bwError.message}`);
      }
    } else {
      const res = (bw ?? {}) as {
        stale?: boolean;
        notify?: boolean;
        title?: string;
        body?: string;
      };
      backupStale = res.stale === true;
      if (res.notify && res.title && res.body) {
        await pushAdminNotice(supabase, res.title, res.body);
      }
    }
  }

  // Rates watchdog: the same second clock for the liquidity-driven bank
  // rates. In automatic mode they are priced when the nightly bank snapshot
  // lands, so a snapshot job gone quiet would leave them frozen with nobody
  // told. The database writes the bell entry (one a day) and hands back the
  // text to push.
  let ratesStale: boolean | null = null;
  if (!dryRun) {
    const { data: rw, error: rwError } = await supabase.rpc("bank_rates_watchdog", {
      p_secret: secret,
    });
    if (rwError) {
      // PGRST202: the function is not in this database (yet) — nothing to watch.
      if (rwError.code !== "PGRST202") {
        errors.push(`rates-watchdog: ${rwError.message}`);
      }
    } else {
      const res = (rw ?? {}) as {
        stale?: boolean;
        notify?: boolean;
        title?: string;
        body?: string;
      };
      ratesStale = res.stale === true;
      if (res.notify && res.title && res.body) {
        await pushAdminNotice(supabase, res.title, res.body, {
          url: "/settings",
          tag: "irf-bank-rates",
        });
      }
    }
  }

  return NextResponse.json({
    ok: errors.length === 0,
    today: todayISO,
    accounts: accounts.length,
    synced,
    active,
    deleted,
    skipped,
    pushed,
    personalActive,
    personalDeleted,
    personalPushed,
    bondActive,
    bondDeleted,
    bondPushed,
    backupStale,
    ratesStale,
    errors,
    ...(dryRun ? { dryRun: true, preview, bondPreview } : {}),
  });
}
