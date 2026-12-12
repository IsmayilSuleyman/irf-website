import type { SupabaseClient } from "@supabase/supabase-js";
import { formatGroupedTrim } from "@/lib/portfolio";
import { commissionToPct } from "@/lib/priceMath";

// The record every change to a money setting leaves: what it was, what it
// became, when. The rows live in public.settings_changes and are written by
// the database itself (a trigger on fund_config for the commission,
// admin_set_bank_product_terms for the rate tables — see the admin_settings
// migration), so no page or route can forget to log, and none can edit the
// log. Only an admin can read it. Tənzimləmələr lists the latest ones.

export type SettingChange = {
  id: number;
  /** ISO timestamp. */
  changedAt: string;
  /** 'commission' | 'deposit_rates' | 'credit_rates' — or a later setting. */
  setting: string;
  oldValue: unknown;
  newValue: unknown;
};

export type SettingChangesStatus =
  /** The table answered (possibly with no rows yet). */
  | "ready"
  /** The table is not there: the migration has not been applied yet. */
  | "pending"
  /** Any other failure. */
  | "failed";

export type SettingChangesResult = {
  status: SettingChangesStatus;
  changes: SettingChange[];
};

// PostgREST's "no such table in the schema cache" (and Postgres's own
// undefined_table, which older versions pass through).
const TABLE_MISSING = new Set(["PGRST205", "42P01"]);

/** The latest changes, newest first. Never throws. */
export async function getSettingsChanges(
  supabase: SupabaseClient,
  limit = 8,
): Promise<SettingChangesResult> {
  try {
    const { data, error } = await supabase
      .from("settings_changes")
      .select("id, changed_at, setting, old_value, new_value")
      .order("changed_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(limit);
    if (error) {
      if (error.code && TABLE_MISSING.has(error.code)) {
        return { status: "pending", changes: [] };
      }
      console.warn("[settings] change history read failed", error);
      return { status: "failed", changes: [] };
    }
    return {
      status: "ready",
      changes: (data ?? []).map((r) => ({
        id: Number(r.id),
        changedAt: String(r.changed_at),
        setting: String(r.setting),
        oldValue: r.old_value as unknown,
        newValue: r.new_value as unknown,
      })),
    };
  } catch (err) {
    console.warn("[settings] change history read failed", err);
    return { status: "failed", changes: [] };
  }
}

// ---------------------------------------------------------------------
// Turning a row into words.
// ---------------------------------------------------------------------

export type DescribedChange = {
  /** What was changed — "Pay komissiyası". */
  label: string;
  /** One entry per value that moved — "3% → 2,5%", "6 ay: 13% → 13,5%". */
  lines: string[];
};

const pct = (n: number) => `${formatGroupedTrim(n, 2)}%`;

const asNumber = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** [{term_months, annual_rate_pct}] → months → rate, ignoring junk. */
function rateTable(v: unknown): Map<number, number> {
  const out = new Map<number, number>();
  if (!Array.isArray(v)) return out;
  for (const row of v) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const months = asNumber(r.term_months);
    const rate = asNumber(r.annual_rate_pct);
    if (months != null && rate != null) out.set(months, rate);
  }
  return out;
}

function rateLines(oldValue: unknown, newValue: unknown): string[] {
  const before = rateTable(oldValue);
  const after = rateTable(newValue);
  const months = [...new Set([...before.keys(), ...after.keys()])].sort(
    (a, b) => a - b,
  );
  const lines: string[] = [];
  for (const m of months) {
    const was = before.get(m);
    const now = after.get(m);
    if (was != null && now != null) {
      if (was !== now) lines.push(`${m} ay: ${pct(was)} → ${pct(now)}`);
    } else if (now != null) {
      lines.push(`${m} ay: ${pct(now)} (yeni)`);
    } else if (was != null) {
      lines.push(`${m} ay: ${pct(was)} (silindi)`);
    }
  }
  return lines;
}

/** A value of a setting this code does not know, short enough for a row. */
function compact(v: unknown): string {
  if (v == null) return "—";
  const text = typeof v === "string" ? v : JSON.stringify(v);
  return text.length > 48 ? `${text.slice(0, 47)}…` : text;
}

export function describeSettingChange(
  change: Pick<SettingChange, "setting" | "oldValue" | "newValue">,
): DescribedChange {
  switch (change.setting) {
    case "commission": {
      const was = asNumber(change.oldValue);
      const now = asNumber(change.newValue);
      const show = (n: number | null) =>
        n == null ? "—" : pct(commissionToPct(n));
      return { label: "Pay komissiyası", lines: [`${show(was)} → ${show(now)}`] };
    }
    case "deposit_rates":
    case "credit_rates": {
      const lines = rateLines(change.oldValue, change.newValue);
      return {
        label:
          change.setting === "deposit_rates"
            ? "Depozit faizləri"
            : "Kredit faizləri",
        lines: lines.length > 0 ? lines : ["—"],
      };
    }
    default:
      // A setting added later still shows up, raw, without a code change.
      return {
        label: change.setting,
        lines: [`${compact(change.oldValue)} → ${compact(change.newValue)}`],
      };
  }
}

const BAKU_PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Baku",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "2026-12-12T10:05:00Z" → "12.12.2026 · 14:05" (Baku time). */
export function formatBakuDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p: Record<string, string> = {};
  for (const part of BAKU_PARTS.formatToParts(d)) p[part.type] = part.value;
  return `${p.day}.${p.month}.${p.year} · ${p.hour}:${p.minute}`;
}
