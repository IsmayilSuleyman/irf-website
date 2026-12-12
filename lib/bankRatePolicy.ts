import type { SupabaseClient } from "@supabase/supabase-js";
import {
  policyFromRow,
  type LiquiditySnapshot,
  type RatePolicy,
} from "@/lib/bankRates";

// Server side of the liquidity-driven rates: what the settings page needs
// to show the rule and its inputs. The policy row is admin-read (RLS); the
// nightly snapshots are readable by every signed-in holder. See
// lib/bankRates for the arithmetic and the dynamic_bank_rates migration for
// the database side, which does the actual pricing.

export type RatePolicyStatus =
  /** The table answered. `policy` is still null if it holds no row. */
  | "ready"
  /** The table is not there: the migration has not been applied yet. */
  | "pending"
  /** Any other failure. */
  | "failed";

export type RatePolicyState = {
  status: RatePolicyStatus;
  policy: RatePolicy | null;
  /** When the database last priced the tables (ISO), and from what. */
  pricedAt: string | null;
  pricedLiquidityPct: number | null;
  /**
   * Automatic mode is on but nothing was priced for 50 hours (or ever) —
   * the same test bank_rates_watchdog pushes on.
   */
  pricingStale: boolean;
  /** The latest nightly snapshot — what the next pricing run will read. */
  snapshot: LiquiditySnapshot | null;
};

// PostgREST's "no such table in the schema cache" (and Postgres's own
// undefined_table, which older versions pass through).
const TABLE_MISSING = new Set(["PGRST205", "42P01"]);

// bank_rates_watchdog's patience: three snapshot firings a day, so two
// days without a pricing run means the job itself has gone quiet.
const STALE_AFTER_MS = 50 * 60 * 60 * 1000;

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

async function latestSnapshot(
  supabase: SupabaseClient,
): Promise<LiquiditySnapshot | null> {
  const { data, error } = await supabase
    .from("bank_daily_snapshots")
    .select("snapshot_date, deposits_azn, bond_funding_azn, loans_azn")
    .order("snapshot_date", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !data) {
    if (error) console.warn("[bank-rates] snapshot read failed", error);
    return null;
  }
  const depositsAzn = num(data.deposits_azn);
  const bondFundingAzn = num(data.bond_funding_azn);
  const loansAzn = num(data.loans_azn);
  if (depositsAzn == null || bondFundingAzn == null || loansAzn == null) return null;
  return { date: String(data.snapshot_date), depositsAzn, bondFundingAzn, loansAzn };
}

/** The policy, its last pricing run and the latest snapshot. Never throws. */
export async function getRatePolicyState(
  supabase: SupabaseClient,
): Promise<RatePolicyState> {
  const empty: RatePolicyState = {
    status: "failed",
    policy: null,
    pricedAt: null,
    pricedLiquidityPct: null,
    pricingStale: false,
    snapshot: null,
  };
  try {
    const [policyRes, snapshot] = await Promise.all([
      supabase.from("bank_rate_policy").select("*").maybeSingle(),
      latestSnapshot(supabase),
    ]);
    if (policyRes.error) {
      if (policyRes.error.code && TABLE_MISSING.has(policyRes.error.code)) {
        return { ...empty, status: "pending", snapshot };
      }
      console.warn("[bank-rates] policy read failed", policyRes.error);
      return { ...empty, snapshot };
    }
    const row = policyRes.data as Record<string, unknown> | null;
    const policy = row ? policyFromRow(row) : null;
    const pricedAt = row?.priced_at ? String(row.priced_at) : null;
    const pricedMs = pricedAt ? Date.parse(pricedAt) : NaN;
    return {
      status: "ready",
      policy,
      pricedAt,
      pricedLiquidityPct: row ? num(row.priced_liquidity_pct) : null,
      pricingStale:
        policy?.auto === true &&
        !(Number.isFinite(pricedMs) && Date.now() - pricedMs <= STALE_AFTER_MS),
      snapshot,
    };
  } catch (err) {
    console.warn("[bank-rates] policy read failed", err);
    return empty;
  }
}
