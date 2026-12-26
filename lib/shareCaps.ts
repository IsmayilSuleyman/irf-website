import type { SupabaseClient } from "@supabase/supabase-js";
import {
  commissionFromPct as fractionFromPct,
  commissionToPct as pctFromFraction,
} from "@/lib/priceMath";

// Pay limitləri: how much of the fund people other than İsmayıl may own.
// fund_config stores two caps, as fractions:
//
//   float_cap_pct     everyone except İsmayıl, together
//   external_cap_pct  the external members, together: a slice INSIDE the
//                     first cap, so whatever they leave is the family's
//
// and 100 % less the first is İsmayıl's own floor. The database enforces
// all of it when an order is placed (share_ownership_caps migration); this
// module reads the caps, checks what is typed and does the display sums.
// Percentages here are plain numbers: 10 = 10 %.

export type ShareCaps = {
  totalUnits: number;
  /** Everyone except İsmayıl, together. */
  othersPct: number;
  /** The external members' slice of it. */
  externalPct: number;
  /** Units taken under each cap: held, plus what is already under way. */
  othersUnits: number;
  externalUnits: number;
};

export type ShareCapsState =
  | { status: "ready"; caps: ShareCaps }
  /** pending: the migration has not been applied yet. failed: anything else. */
  | { status: "pending" | "failed"; caps: null };

/** What admin_share_caps answers, or null if any figure is missing. */
export function shareCapsFromRow(data: unknown): ShareCaps | null {
  if (!data || typeof data !== "object") return null;
  const row = data as Record<string, unknown>;
  const read = (key: string) => {
    const v = row[key];
    return v == null || v === "" ? NaN : Number(v);
  };
  const caps: ShareCaps = {
    totalUnits: read("total_units"),
    othersPct: pctFromFraction(read("float_cap_pct")),
    externalPct: pctFromFraction(read("external_cap_pct")),
    othersUnits: read("others_units"),
    externalUnits: read("external_units"),
  };
  return Object.values(caps).every(Number.isFinite) ? caps : null;
}

/** The caps and how much of each is taken. Admin only. Never throws. */
export async function getShareCaps(
  supabase: SupabaseClient,
): Promise<ShareCapsState> {
  try {
    const { data, error } = await supabase.rpc("admin_share_caps");
    // PGRST202: the function is not in this database yet.
    if (error?.code === "PGRST202") return { status: "pending", caps: null };
    const caps = error ? null : shareCapsFromRow(data);
    if (caps) return { status: "ready", caps };
    console.warn("[settings] share caps read failed", error ?? data);
  } catch (err) {
    console.warn("[settings] share caps read failed", err);
  }
  return { status: "failed", caps: null };
}

function readPct(text: string): number | null {
  const t = text.trim().replace(/\s*%$/, "").replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const pct = Number(t);
  return pct <= 100 ? pct : null;
}

/**
 * Reads the two caps typed as percentages ("10", "2,5", "7.25 %"), for the
 * settings form and the route behind it: one rule on both sides. The
 * database checks the same again.
 */
export function parseShareCaps(
  others: string,
  external: string,
): { othersPct: number; externalPct: number } | { error: string } {
  const othersPct = readPct(others);
  const externalPct = readPct(external);
  if (othersPct == null || externalPct == null) {
    return { error: "Limitləri 0–100 arası faizlə yazın — məsələn 10 və ya 2,5." };
  }
  if (externalPct > othersPct) {
    return { error: "Kənar üzvlərin limiti ümumi limitdən çox ola bilməz." };
  }
  return { othersPct, externalPct };
}

/** The arguments of admin_set_share_caps. */
export const shareCapsPayload = (caps: {
  othersPct: number;
  externalPct: number;
}) => ({
  p_float_cap_pct: fractionFromPct(caps.othersPct),
  p_external_cap_pct: fractionFromPct(caps.externalPct),
});

// Units show four decimals; rounding here keeps float dust out of "is
// anything left" and "is it over".
const units = (n: number) => Math.round(n * 10_000) / 10_000;

/** A percentage of the fund in units, and how it compares with what is taken. */
export function capRoom(totalUnits: number, capPct: number, takenUnits: number) {
  const limit = units((totalUnits * capPct) / 100);
  return {
    limit,
    free: Math.max(0, units(limit - takenUnits)),
    over: Math.max(0, units(takenUnits - limit)),
  };
}
