import type { ProductTerm } from "@/lib/bankTermsData";
import { formatGroupedTrim } from "@/lib/portfolio";

// Liquidity-driven bank rates — the pure, client-safe arithmetic.
//
// The advertised deposit and credit tables can follow the bank's liquidity
// (Tənzimləmələr → Faiz dərəcələri → Avtomatik). The rule, every number of
// which is stored in public.bank_rate_policy:
//
//   liquidity %  = (deposits + bond funding − loans) / (deposits + bond funding)
//   scarcity     = 0 at `fullLiquidityPct` or above, 1 at `emptyLiquidityPct`
//                  or below, a straight line between
//   rate(term)   = min + term premium + shift
//   shift        = scarcity × (max − min − largest premium), rounded to step
//
// Plenty of liquidity → the lowest rates (the bank wants to lend and does not
// need deposits); little liquidity → the highest (loans cost more, deposits
// earn more). The whole term ladder moves together and no rate leaves
// [min, max].
//
// THE DATABASE PRICES; THIS FILE PREVIEWS. bank_rates_compute /
// bank_liquidity_pct (migration 20261212150000_dynamic_bank_rates) are the
// authority and run nightly; the functions here mirror them so the settings
// page can show "what would the rates be" as the admin types. Both sides
// work in whole hundredths of a percent (and whole qəpik) with the same
// half-up rounding, so they agree to the last digit — change them together.

export type RateProduct = "credit" | "deposit";

/** A term on offer and how far it sits above the product's base rate. */
export type LadderRow = { termMonths: number; premiumPct: number };

export type ProductPolicy = {
  minPct: number;
  maxPct: number;
  ladder: LadderRow[];
};

export type RateCurve = {
  /** Liquidity at or above this: the lowest rates. */
  fullLiquidityPct: number;
  /** Liquidity at or below this: the highest rates. */
  emptyLiquidityPct: number;
  /** Rates move in steps of this many percentage points. */
  stepPct: number;
};

export type RatePolicy = RateCurve & {
  auto: boolean;
  credit: ProductPolicy;
  deposit: ProductPolicy;
};

/** The figures of one nightly bank snapshot that liquidity is read from. */
export type LiquiditySnapshot = {
  /** YYYY-MM-DD (Baku). */
  date: string;
  depositsAzn: number;
  bondFundingAzn: number;
  loansAzn: number;
};

export const RATE_STEPS = [0.25, 0.5, 1] as const;

/** What the policy starts as (the migration seeds the same numbers). */
export const DEFAULT_RATE_CURVE: RateCurve = {
  fullLiquidityPct: 60,
  emptyLiquidityPct: 0,
  stepPct: 0.5,
};
export const DEFAULT_RATE_BOUNDS: Record<RateProduct, { minPct: number; maxPct: number }> = {
  credit: { minPct: 9, maxPct: 18 },
  deposit: { minPct: 11, maxPct: 16 },
};

export const PRODUCT_LABEL: Record<RateProduct, string> = {
  credit: "Kredit",
  deposit: "Depozit",
};

/** A percentage in whole hundredths. */
const bp = (pct: number) => Math.round(pct * 100);

/** Whole-number division, exact for the magnitudes used here. */
const idiv = (a: number, b: number) => (a - (a % b)) / b;

/**
 * Liquidity as a percentage with two decimals (half up), never outside
 * 0–100. Nothing to lend from — no funding, or more lent than funded —
 * reads as 0. Mirrors bank_liquidity_pct.
 */
export function liquidityPct(
  depositsAzn: number,
  bondFundingAzn: number,
  loansAzn: number,
): number {
  const funding = Math.round(depositsAzn * 100) + Math.round(bondFundingAzn * 100);
  const loans = Math.round(loansAzn * 100);
  if (!(funding > 0)) return 0;
  const free = Math.max(0, Math.min(funding, funding - loans));
  return idiv(2 * 10000 * free + funding, 2 * funding) / 100;
}

export const snapshotLiquidityPct = (s: LiquiditySnapshot) =>
  liquidityPct(s.depositsAzn, s.bondFundingAzn, s.loansAzn);

/** The free cash and the funding behind a snapshot's liquidity figure. */
export function snapshotFunding(s: LiquiditySnapshot): {
  fundingAzn: number;
  freeAzn: number;
} {
  const fundingAzn = s.depositsAzn + s.bondFundingAzn;
  return { fundingAzn, freeAzn: fundingAzn - s.loansAzn };
}

/**
 * One product's table at a given liquidity, shortest term first. Null when
 * the inputs cannot be priced (see validatePolicy for the reasons, in
 * words). Mirrors bank_rates_compute.
 */
export function computeRates(
  liquidity: number,
  product: ProductPolicy,
  curve: RateCurve,
): ProductTerm[] | null {
  const liq = Math.max(0, Math.min(10000, bp(liquidity)));
  const min = bp(product.minPct);
  const max = bp(product.maxPct);
  const full = bp(curve.fullLiquidityPct);
  const empty = bp(curve.emptyLiquidityPct);
  const step = bp(curve.stepPct);
  const den = full - empty;
  if (
    ![liq, min, max, full, empty, step].every(Number.isFinite) ||
    den <= 0 ||
    step <= 0 ||
    max < min ||
    product.ladder.length === 0
  ) {
    return null;
  }
  const premiums = product.ladder.map((r) => bp(r.premiumPct));
  if (!premiums.every(Number.isFinite)) return null;
  const range = max - min - Math.max(...premiums);
  if (range < 0) return null;

  // scarcity = num / den, between 0 and 1
  const num = Math.max(0, Math.min(den, full - liq));
  const shift =
    num === den
      ? range
      : Math.min(range, idiv(2 * range * num + den * step, 2 * den * step) * step);

  return product.ladder
    .map((r, i) => ({
      termMonths: r.termMonths,
      annualRatePct: (min + premiums[i] + shift) / 100,
    }))
    .sort((a, b) => a.termMonths - b.termMonths);
}

/**
 * The ladder a hand-set table implies: each term's premium is its rate
 * minus the table's lowest rate. What the editor starts from when
 * automatic mode is switched on.
 */
export function ladderFromTerms(terms: ProductTerm[]): LadderRow[] {
  if (terms.length === 0) return [];
  const lo = Math.min(...terms.map((t) => bp(t.annualRatePct)));
  return terms
    .map((t) => ({
      termMonths: t.termMonths,
      premiumPct: (bp(t.annualRatePct) - lo) / 100,
    }))
    .sort((a, b) => a.termMonths - b.termMonths);
}

export type TermGroup = { fromMonths: number; toMonths: number; ratePct: number };

/**
 * Neighbouring months at the same rate, folded into one range for display:
 * 1, 2, 3 ay at 9% → "1–3 ay". Only truly consecutive months fold — 3 and
 * 6 ay at one rate stay two entries, since 4 and 5 ay are not on offer.
 */
export function groupTerms(terms: ProductTerm[]): TermGroup[] {
  const sorted = [...terms].sort((a, b) => a.termMonths - b.termMonths);
  const out: TermGroup[] = [];
  for (const t of sorted) {
    const last = out[out.length - 1];
    if (
      last &&
      last.toMonths + 1 === t.termMonths &&
      bp(last.ratePct) === bp(t.annualRatePct)
    ) {
      last.toMonths = t.termMonths;
    } else {
      out.push({
        fromMonths: t.termMonths,
        toMonths: t.termMonths,
        ratePct: t.annualRatePct,
      });
    }
  }
  return out;
}

export const termGroupLabel = (g: Pick<TermGroup, "fromMonths" | "toMonths">) =>
  g.fromMonths === g.toMonths
    ? `${g.fromMonths} ay`
    : `${g.fromMonths}–${g.toMonths} ay`;

const num = (n: number) => formatGroupedTrim(n, 2);
const twoDecimals = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

/**
 * Why a policy cannot be saved, in Azerbaijani — or null when it can. The
 * same rules set_bank_rate_policy enforces in the database.
 */
export function validatePolicy(p: RatePolicy): string | null {
  const curve = [p.fullLiquidityPct, p.emptyLiquidityPct];
  if (!curve.every((n) => Number.isFinite(n) && twoDecimals(n))) {
    return "Likvidlik aralığı: iki onluq rəqəmədək ədəd yazın.";
  }
  if (
    p.emptyLiquidityPct < 0 ||
    p.fullLiquidityPct > 100 ||
    p.emptyLiquidityPct >= p.fullLiquidityPct
  ) {
    return "Likvidlik aralığı: aşağı hədd yuxarı həddən kiçik, hər ikisi 0–100 arasında olmalıdır.";
  }
  if (!RATE_STEPS.some((s) => s === p.stepPct)) {
    return "Addım 0,25, 0,5 və ya 1 faiz bəndi ola bilər.";
  }
  for (const key of ["credit", "deposit"] as const) {
    const name = PRODUCT_LABEL[key];
    const prod = p[key];
    if (
      ![prod.minPct, prod.maxPct].every((n) => Number.isFinite(n) && twoDecimals(n))
    ) {
      return `${name}: faiz həddinə iki onluq rəqəmədək ədəd yazın.`;
    }
    if (prod.minPct < 0 || prod.maxPct > 100 || prod.minPct > prod.maxPct) {
      return `${name}: faiz həddi 0–100 arasında olmalı, aşağı hədd yuxarıdan böyük olmamalıdır.`;
    }
    if (prod.ladder.length === 0) return `${name}: ən azı bir müddət olmalıdır.`;
    if (prod.ladder.length > 60) return `${name}: həddindən çox sətir (maksimum 60).`;
    const seen = new Set<number>();
    for (const row of prod.ladder) {
      if (
        !Number.isInteger(row.termMonths) ||
        row.termMonths < 1 ||
        row.termMonths > 120
      ) {
        return `${name}: müddət 1–120 ay aralığında tam ədəd olmalıdır.`;
      }
      if (
        !Number.isFinite(row.premiumPct) ||
        !twoDecimals(row.premiumPct) ||
        row.premiumPct < 0 ||
        row.premiumPct > 100
      ) {
        return `${name}, ${row.termMonths} ay: əlavə 0–100 arasında, iki onluq rəqəmədək olmalıdır.`;
      }
      if (seen.has(row.termMonths)) {
        return `${name}: eyni müddət (${row.termMonths} ay) iki dəfə daxil edilib.`;
      }
      seen.add(row.termMonths);
    }
    const top = Math.max(...prod.ladder.map((r) => r.premiumPct));
    if (bp(top) > bp(prod.maxPct) - bp(prod.minPct)) {
      return `${name}: ən böyük müddət əlavəsi (${num(top)}) hədlər arasındakı fərqdən (${num(prod.maxPct - prod.minPct)}) çoxdur.`;
    }
  }
  return null;
}

// ---------------------------------------------------------------------
// To and from the database's shape (snake_case JSON).
// ---------------------------------------------------------------------

const asNumber = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

function ladderFromJson(v: unknown): LadderRow[] | null {
  if (!Array.isArray(v)) return null;
  const out: LadderRow[] = [];
  for (const row of v) {
    if (!row || typeof row !== "object") return null;
    const r = row as Record<string, unknown>;
    const termMonths = asNumber(r.term_months);
    const premiumPct = asNumber(r.premium_pct);
    if (termMonths == null || premiumPct == null) return null;
    out.push({ termMonths, premiumPct });
  }
  return out.sort((a, b) => a.termMonths - b.termMonths);
}

/**
 * A bank_rate_policy row (or the JSON the policy functions answer with) →
 * RatePolicy. Null when anything is missing or malformed.
 */
export function policyFromRow(row: unknown): RatePolicy | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const n = {
    full: asNumber(r.full_liquidity_pct),
    empty: asNumber(r.empty_liquidity_pct),
    step: asNumber(r.step_pct),
    cMin: asNumber(r.credit_min_pct),
    cMax: asNumber(r.credit_max_pct),
    dMin: asNumber(r.deposit_min_pct),
    dMax: asNumber(r.deposit_max_pct),
  };
  const credit = ladderFromJson(r.credit_ladder);
  const deposit = ladderFromJson(r.deposit_ladder);
  if (
    n.full == null || n.empty == null || n.step == null ||
    n.cMin == null || n.cMax == null || n.dMin == null || n.dMax == null ||
    !credit || !deposit
  ) {
    return null;
  }
  return {
    auto: r.auto === true,
    fullLiquidityPct: n.full,
    emptyLiquidityPct: n.empty,
    stepPct: n.step,
    credit: { minPct: n.cMin, maxPct: n.cMax, ladder: credit },
    deposit: { minPct: n.dMin, maxPct: n.dMax, ladder: deposit },
  };
}

const ladderToJson = (ladder: LadderRow[]) =>
  [...ladder]
    .sort((a, b) => a.termMonths - b.termMonths)
    .map((r) => ({ term_months: r.termMonths, premium_pct: r.premiumPct }));

/** RatePolicy → the p_policy argument of admin_set_bank_rate_policy. */
export function policyToPayload(p: RatePolicy): Record<string, unknown> {
  return {
    auto: p.auto,
    full_liquidity_pct: p.fullLiquidityPct,
    empty_liquidity_pct: p.emptyLiquidityPct,
    step_pct: p.stepPct,
    credit_min_pct: p.credit.minPct,
    credit_max_pct: p.credit.maxPct,
    deposit_min_pct: p.deposit.minPct,
    deposit_max_pct: p.deposit.maxPct,
    credit_ladder: ladderToJson(p.credit.ladder),
    deposit_ladder: ladderToJson(p.deposit.ladder),
  };
}

/**
 * The policy a request body carries (camelCase, as the settings card sends
 * it) → RatePolicy with plain numbers. Null when the shape is wrong; the
 * VALUES are judged by validatePolicy.
 */
export function policyFromBody(body: unknown): RatePolicy | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const product = (v: unknown): ProductPolicy | null => {
    if (!v || typeof v !== "object") return null;
    const o = v as Record<string, unknown>;
    const minPct = asNumber(o.minPct);
    const maxPct = asNumber(o.maxPct);
    if (minPct == null || maxPct == null || !Array.isArray(o.ladder)) return null;
    const ladder: LadderRow[] = [];
    for (const row of o.ladder) {
      if (!row || typeof row !== "object") return null;
      const r = row as Record<string, unknown>;
      const termMonths = asNumber(r.termMonths);
      const premiumPct = asNumber(r.premiumPct);
      if (termMonths == null || premiumPct == null) return null;
      ladder.push({ termMonths, premiumPct });
    }
    return { minPct, maxPct, ladder };
  };
  const full = asNumber(b.fullLiquidityPct);
  const empty = asNumber(b.emptyLiquidityPct);
  const step = asNumber(b.stepPct);
  const credit = product(b.credit);
  const deposit = product(b.deposit);
  if (full == null || empty == null || step == null || !credit || !deposit) return null;
  return {
    auto: b.auto === true,
    fullLiquidityPct: full,
    emptyLiquidityPct: empty,
    stepPct: step,
    credit,
    deposit,
  };
}
