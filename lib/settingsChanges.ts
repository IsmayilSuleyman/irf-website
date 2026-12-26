import type { SupabaseClient } from "@supabase/supabase-js";
import { formatGroupedTrim } from "@/lib/portfolio";
import { commissionToPct } from "@/lib/priceMath";
import {
  PRODUCT_LABEL,
  policyFromRow,
  termGroupLabel,
  type RateProduct,
} from "@/lib/bankRates";

// The record every change to a money setting leaves: what it was, what it
// became, when. The rows live in public.settings_changes and are written by
// the database itself (triggers on fund_config for the commission and the
// ownership caps, admin_set_bank_product_terms for the hand-set rate tables,
// and reprice_bank_rates / set_bank_rate_policy for the liquidity-driven
// ones — see the admin_settings, dynamic_bank_rates and share_ownership_caps
// migrations), so no page or route can forget to log, and none can edit the
// log. Only an admin can read it. Tənzimləmələr lists the latest ones.

export type SettingChange = {
  id: number;
  /** ISO timestamp. */
  changedAt: string;
  /**
   * 'commission' | 'share_caps' (who may own how much of the fund) |
   * 'deposit_rates' | 'credit_rates' (hand-set tables) |
   * 'deposit_rates_auto' | 'credit_rates_auto' (priced from liquidity) |
   * 'bank_rate_policy' (the rule itself) — or a later setting.
   */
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

/** How many entries the Tarixçə card lists. */
export const HISTORY_ENTRIES = 8;

/**
 * The latest changes, newest first. Never throws. The default reads three
 * rows per entry the card lists: a repricing night writes two rows that
 * read as one entry (see historyEntries), so this always fills the card
 * with whole entries.
 */
export async function getSettingsChanges(
  supabase: SupabaseClient,
  limit = HISTORY_ENTRIES * 3,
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

/**
 * The same with neighbouring months that moved alike folded into one
 * entry — "1–3 ay: 9% → 12,5%".
 */
function foldedRateLines(oldValue: unknown, newValue: unknown): string[] {
  const before = rateTable(oldValue);
  const after = rateTable(newValue);
  const months = [...new Set([...before.keys(), ...after.keys()])].sort(
    (a, b) => a - b,
  );
  type Run = { fromMonths: number; toMonths: number; text: string };
  const runs: Run[] = [];
  for (const m of months) {
    const was = before.get(m);
    const now = after.get(m);
    let text: string;
    if (was != null && now != null) {
      if (was === now) continue;
      text = `${pct(was)} → ${pct(now)}`;
    } else if (now != null) {
      text = `${pct(now)} (yeni)`;
    } else {
      text = `${pct(was as number)} (silindi)`;
    }
    const last = runs[runs.length - 1];
    if (last && last.toMonths + 1 === m && last.text === text) last.toMonths = m;
    else runs.push({ fromMonths: m, toMonths: m, text });
  }
  return runs.map((r) => `${termGroupLabel(r)}: ${r.text}`);
}

/** "12–16%" — a table's lowest and highest rate (one figure when equal). */
function rateSpan(table: Map<number, number>): string {
  const rates = [...table.values()];
  const lo = Math.min(...rates);
  const hi = Math.max(...rates);
  return lo === hi ? pct(lo) : `${formatGroupedTrim(lo, 2)}–${pct(hi)}`;
}

/**
 * How a table the liquidity rule repriced moved, in as few words as it
 * takes. The rule shifts every term by the same amount, so the usual
 * answer is one entry — "12–16% → 12,5–16,5%". A table whose terms changed
 * as well (the ladder was edited in the same save) is spelled out.
 */
function shiftLines(oldRates: unknown, newRates: unknown): string[] {
  const before = rateTable(oldRates);
  const after = rateTable(newRates);
  const sameTerms =
    before.size > 0 &&
    before.size === after.size &&
    [...before.keys()].every((m) => after.has(m));
  if (sameTerms) {
    const moves = new Set(
      [...before].map(([m, was]) => Math.round(((after.get(m) as number) - was) * 100)),
    );
    if (moves.size === 1) {
      return moves.has(0) ? [] : [`${rateSpan(before)} → ${rateSpan(after)}`];
    }
  }
  return foldedRateLines(oldRates, newRates);
}

/** { liquidity_pct, rates } — one side of an automatic repricing. */
function autoValue(v: unknown): { liquidityPct: number | null; rates: unknown } {
  if (!v || typeof v !== "object" || Array.isArray(v)) {
    return { liquidityPct: null, rates: null };
  }
  const o = v as Record<string, unknown>;
  return { liquidityPct: asNumber(o.liquidity_pct), rates: o.rates };
}

const AUTO_PRODUCT: Record<string, RateProduct> = {
  credit_rates_auto: "credit",
  deposit_rates_auto: "deposit",
};

/** An automatic repricing row, taken apart: the liquidity, then the table. */
function autoParts(change: Pick<SettingChange, "oldValue" | "newValue">): {
  liquidity: string | null;
  lines: string[];
} {
  const was = autoValue(change.oldValue);
  const now = autoValue(change.newValue);
  // Said as one figure when it did not move (the rule itself was edited)
  // or there is no earlier run to compare with.
  const liquidity =
    now.liquidityPct == null
      ? null
      : was.liquidityPct == null || was.liquidityPct === now.liquidityPct
        ? `Likvidlik ${pct(now.liquidityPct)}`
        : `Likvidlik ${pct(was.liquidityPct)} → ${pct(now.liquidityPct)}`;
  return { liquidity, lines: shiftLines(was.rates, now.rates) };
}

/** What a save of the rate rule changed, one entry per thing that moved. */
function policyLines(oldValue: unknown, newValue: unknown): string[] {
  const was = policyFromRow(oldValue);
  const now = policyFromRow(newValue);
  if (!now) return [];
  const n = (x: number) => formatGroupedTrim(x, 2);
  const range = (a: number, b: number) => `${n(a)}–${n(b)}%`;
  const onOff = (b: boolean) => (b ? "açıq" : "bağlı");
  const lines: string[] = [];
  if (!was) {
    lines.push(`Avtomatik rejim: ${onOff(now.auto)}`);
    return lines;
  }
  if (was.auto !== now.auto) {
    lines.push(`Avtomatik rejim: ${onOff(was.auto)} → ${onOff(now.auto)}`);
  }
  for (const key of ["credit", "deposit"] as const) {
    const a = was[key];
    const b = now[key];
    const name = PRODUCT_LABEL[key];
    if (a.minPct !== b.minPct || a.maxPct !== b.maxPct) {
      lines.push(
        `${name} həddi: ${range(a.minPct, a.maxPct)} → ${range(b.minPct, b.maxPct)}`,
      );
    }
    if (JSON.stringify(a.ladder) !== JSON.stringify(b.ladder)) {
      lines.push(`${name} müddətləri dəyişdi`);
    }
  }
  if (
    was.emptyLiquidityPct !== now.emptyLiquidityPct ||
    was.fullLiquidityPct !== now.fullLiquidityPct
  ) {
    lines.push(
      `Likvidlik aralığı: ${range(was.emptyLiquidityPct, was.fullLiquidityPct)} → ${range(now.emptyLiquidityPct, now.fullLiquidityPct)}`,
    );
  }
  if (was.stepPct !== now.stepPct) {
    lines.push(`Addım: ${n(was.stepPct)} → ${n(now.stepPct)}`);
  }
  return lines;
}

/** Which of the two ownership caps moved, in the settings card's words. */
function capLines(oldValue: unknown, newValue: unknown): string[] {
  const read = (v: unknown, key: string) =>
    v && typeof v === "object" ? asNumber((v as Record<string, unknown>)[key]) : null;
  const show = (n: number | null) => (n == null ? "—" : pct(commissionToPct(n)));
  return [
    { key: "float_cap_pct", name: "İsmayıldan başqa hamı" },
    { key: "external_cap_pct", name: "Kənar üzvlər" },
  ].flatMap(({ key, name }) => {
    const was = read(oldValue, key);
    const now = read(newValue, key);
    return was === now ? [] : [`${name}: ${show(was)} → ${show(now)}`];
  });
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
    case "share_caps": {
      const lines = capLines(change.oldValue, change.newValue);
      return { label: "Pay limitləri", lines: lines.length > 0 ? lines : ["—"] };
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
    case "deposit_rates_auto":
    case "credit_rates_auto": {
      const { liquidity, lines } = autoParts(change);
      return {
        label:
          change.setting === "deposit_rates_auto"
            ? "Depozit faizləri · avtomatik"
            : "Kredit faizləri · avtomatik",
        lines: [...(liquidity ? [liquidity] : []), ...(lines.length > 0 ? lines : ["—"])],
      };
    }
    case "bank_rate_policy": {
      const lines = policyLines(change.oldValue, change.newValue);
      return { label: "Faiz qaydası", lines: lines.length > 0 ? lines : ["—"] };
    }
    default:
      // A setting added later still shows up, raw, without a code change.
      return {
        label: change.setting,
        lines: [`${compact(change.oldValue)} → ${compact(change.newValue)}`],
      };
  }
}

export type HistoryEntry = DescribedChange & {
  /** Stable React key. */
  key: string;
  /** ISO timestamp. */
  changedAt: string;
};

/**
 * The rows as the Tarixçə card lists them, newest first. A repricing writes
 * one row per product at the same instant; the pair reads as one entry —
 * the liquidity that moved them, then each table — so a week of nightly
 * repricings does not push a commission change off the card.
 */
export function historyEntries(
  changes: SettingChange[],
  max = HISTORY_ENTRIES,
): HistoryEntry[] {
  const out: HistoryEntry[] = [];
  for (let i = 0; i < changes.length && out.length < max; i++) {
    const c = changes[i];
    const next = changes[i + 1];
    const product = AUTO_PRODUCT[c.setting];
    const nextProduct = next ? AUTO_PRODUCT[next.setting] : undefined;
    if (
      product &&
      nextProduct &&
      nextProduct !== product &&
      next.changedAt === c.changedAt
    ) {
      const parts: Record<RateProduct, ReturnType<typeof autoParts>> = {
        [product]: autoParts(c),
        [nextProduct]: autoParts(next),
      } as Record<RateProduct, ReturnType<typeof autoParts>>;
      const liquidity = parts.credit.liquidity ?? parts.deposit.liquidity;
      const lines = (["credit", "deposit"] as const).flatMap((p) =>
        parts[p].lines.map((line) => `${PRODUCT_LABEL[p]} ${line}`),
      );
      out.push({
        key: `${c.id}+${next.id}`,
        changedAt: c.changedAt,
        label: "Faiz dərəcələri · avtomatik",
        lines: [...(liquidity ? [liquidity] : []), ...(lines.length > 0 ? lines : ["—"])],
      });
      i++;
      continue;
    }
    out.push({ key: String(c.id), changedAt: c.changedAt, ...describeSettingChange(c) });
  }
  return out;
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
