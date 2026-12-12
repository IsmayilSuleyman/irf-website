import type { SupabaseClient } from "@supabase/supabase-js";
import { sendPushAll, type StoredSub } from "@/lib/push";

// İsmayılBank's own payment reminders: every istiqraz coupon / nominal the
// bank owes and has not recorded yet lands in the admin's bell + web push
// (sync_bond_payment_reminders — window, stages and recipients are
// documented in the migration). Callers: the daily 06:00 cron, and
// /api/admin/bonds right after a trade is settled or a payment is recorded,
// so the bell follows at once instead of waiting for the next morning.

/** Where a tapped reminder lands: the payments card in Tənzimləmələr. */
export const BOND_REMINDER_URL = "/settings#istiqraz";

// PostgREST's "no such function in the schema cache" — the reminder
// migration has not been applied to this database (yet).
const FUNCTION_MISSING = "PGRST202";

export type BondReminderSync = {
  active: number;
  deleted: number;
  pushed: number;
  error?: string;
  /** The reminder functions are not in this database yet — nothing to sync. */
  missing?: boolean;
};

type SyncResult = {
  active?: number;
  deleted?: number;
  pushes?: Array<{
    subs?: StoredSub[];
    title?: string;
    body?: string;
    unread?: number;
    tag?: string;
  }>;
};

/**
 * Reconcile the admin's bond reminders and push the newly due ones.
 * Never throws — a failure comes back in `error`, so neither caller's
 * main job (the bank reminders, the recorded payment) is affected.
 */
export async function syncBondPaymentReminders(
  supabase: SupabaseClient,
  secret: string,
): Promise<BondReminderSync> {
  try {
    const { data, error } = await supabase.rpc("sync_bond_payment_reminders", {
      p_secret: secret,
    });
    if (error) {
      if (error.code === FUNCTION_MISSING) {
        return { active: 0, deleted: 0, pushed: 0, missing: true };
      }
      return { active: 0, deleted: 0, pushed: 0, error: error.message };
    }

    const res = (data ?? {}) as SyncResult;
    let pushed = 0;
    for (const push of res.pushes ?? []) {
      if (!push.subs || push.subs.length === 0 || !push.title || !push.body) {
        continue;
      }
      pushed += 1;
      await sendPushAll(push.subs, {
        title: push.title,
        body: push.body,
        url: BOND_REMINDER_URL,
        unread: push.unread,
        tag: push.tag ?? "irf-bond-due",
      });
    }
    return { active: res.active ?? 0, deleted: res.deleted ?? 0, pushed };
  } catch (err) {
    return { active: 0, deleted: 0, pushed: 0, error: String(err) };
  }
}

export type BondReminderPreview = {
  /** The Baku date the preview was computed for. */
  today?: string;
  preview: unknown[] | null;
  error?: string;
  /** The reminder functions are not in this database yet. */
  missing?: boolean;
};

/**
 * What the reconcile WOULD write — the cron's ?dryRun=1 preview, for
 * today or a simulated `today` (YYYY-MM-DD). Writes nothing. The settings
 * page also uses it as its "is the reminder installed?" probe.
 */
export async function previewBondPaymentReminders(
  supabase: SupabaseClient,
  secret: string,
  today?: string | null,
): Promise<BondReminderPreview> {
  try {
    const { data, error } = await supabase.rpc("sync_bond_payment_reminders", {
      p_secret: secret,
      p_dry_run: true,
      ...(today ? { p_today: today } : {}),
    });
    if (error) {
      if (error.code === FUNCTION_MISSING) return { preview: null, missing: true };
      return { preview: null, error: error.message };
    }
    const res = (data ?? {}) as { today?: string; preview?: unknown[] };
    return { today: res.today, preview: res.preview ?? [] };
  } catch (err) {
    return { preview: null, error: String(err) };
  }
}
