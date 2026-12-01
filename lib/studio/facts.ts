import type { ProductTerm } from "@/lib/bankTermsData";
import { NBSP, formatGrouped, formatGroupedTrim } from "@/lib/portfolio";
import type {
  NavDot,
  PeriodFact,
  PeriodId,
  SectorSlice,
} from "@/lib/studio/types";

// Pure derivations behind the posters' numbers: how the live rate tiers,
// the recorded unit prices and the holdings turn into the figures and
// sentences a template quotes. No fetching here (lib/studio/data.ts does
// that) and no canvas — everything is unit-testable.

// ── Formatting ───────────────────────────────────────────────────────────
// Manual, like the rest of the app: no Intl, so the server render and the
// browser agree on every string (see lib/portfolio.ts).

const AZ_MONTHS = [
  "yanvar", "fevral", "mart", "aprel", "may", "iyun",
  "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr",
];
const AZ_MONTHS_SHORT = [
  "yan", "fev", "mar", "apr", "may", "iyn",
  "iyl", "avq", "sen", "okt", "noy", "dek",
];

/** "2026-12-01" → "1 dekabr 2026" (or "1 dek 2026"). */
export function azDate(iso: string, short = false): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d || m < 1 || m > 12) return iso;
  return `${d} ${(short ? AZ_MONTHS_SHORT : AZ_MONTHS)[m - 1]} ${y}`;
}

/**
 * Upper-casing with the Azerbaijani dotted/dotless I pair handled by hand:
 * "kredit" → "KREDİT", "qızıl" → "QIZIL". toLocaleUpperCase("az") would do
 * it only where the runtime ships that locale's data.
 */
export function upperAz(s: string): string {
  return s.replace(/i/g, "İ").replace(/ı/g, "I").toUpperCase();
}

/** 6.9 → "6,9%", 16 → "16%". */
export const ratePct = (n: number, maxDecimals = 2): string =>
  `${formatGroupedTrim(n, maxDecimals)}%`;

/** 0.184 → "+18,4%", -0.032 → "−3,2%", 0.0002 → "0%". */
export function signedPct(fraction: number, maxDecimals = 1): string {
  const abs = Math.abs(fraction * 100);
  const isZero = Number(abs.toFixed(maxDecimals)) === 0;
  const sign = isZero ? "" : fraction < 0 ? "−" : "+";
  return `${sign}${formatGroupedTrim(abs, maxDecimals)}%`;
}

/** 0.1 → "0,10 ₼" — the ₼ rides on a non-breaking space. */
export const azn = (n: number, decimals = 2): string =>
  `${formatGrouped(n, decimals)}${NBSP}₼`;

/** First number in a text: "87,5%" → 87.5, "illik 16%-dək" → 16. */
export function looseNumber(text: string): number | null {
  const m = text.replace(/\s/g, "").match(/[-−]?\d+(?:[.,]\d+)?/);
  if (!m) return null;
  const n = Number(m[0].replace("−", "-").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

// ── Rate tiers ───────────────────────────────────────────────────────────

export const sortedTerms = (terms: ProductTerm[]): ProductTerm[] =>
  [...terms].sort((a, b) => a.termMonths - b.termMonths);

/** The tier with the highest rate (the longest one on a tie). */
export function topTerm(terms: ProductTerm[]): ProductTerm | null {
  let best: ProductTerm | null = null;
  for (const t of sortedTerms(terms)) {
    if (!best || t.annualRatePct >= best.annualRatePct) best = t;
  }
  return best;
}

export const monthsLabel = (from: number, to: number): string =>
  from === to ? `${from} ay` : `${from}–${to} ay`;

/** "3, 6, 9 və ya 12" — the deposit terms as a spoken list. */
export function joinOr(values: number[]): string {
  if (values.length === 0) return "";
  if (values.length === 1) return String(values[0]);
  return `${values.slice(0, -1).join(", ")} və ya ${values[values.length - 1]}`;
}

/**
 * The terms sharing the LOWEST rate, as one span: with the standing tiers
 * that is "1–3 ay at 0%", the line every credit poster leads with.
 */
export function cheapestSpan(
  terms: ProductTerm[],
): { from: number; to: number; ratePct: number } | null {
  const sorted = sortedTerms(terms);
  if (sorted.length === 0) return null;
  const min = Math.min(...sorted.map((t) => t.annualRatePct));
  const group = sorted.filter((t) => t.annualRatePct === min);
  return {
    from: group[0].termMonths,
    to: group[group.length - 1].termMonths,
    ratePct: min,
  };
}

export type RateRow = { term: string; rate: string; hi: boolean };

/**
 * The credit ladder in three rows: the cheapest span, a tier near the
 * middle of the range and the longest one — "1–3 ay 0%, 6 ay 1,5%, 12 ay
 * 6,9%" for the standing tiers. Twelve tiers don't fit a poster; three
 * tell the same story.
 */
export function creditRows(terms: ProductTerm[]): RateRow[] {
  const cheap = cheapestSpan(terms);
  if (!cheap) return [];
  const rows: RateRow[] = [
    { term: monthsLabel(cheap.from, cheap.to), rate: ratePct(cheap.ratePct), hi: true },
  ];
  const rest = sortedTerms(terms).filter((t) => t.annualRatePct > cheap.ratePct);
  if (rest.length === 0) return rows;
  const last = rest[rest.length - 1];
  if (rest.length > 1) {
    const target = last.termMonths / 2;
    let mid = rest[0];
    for (const t of rest.slice(0, -1)) {
      if (Math.abs(t.termMonths - target) < Math.abs(mid.termMonths - target)) mid = t;
    }
    rows.push({ term: `${mid.termMonths} ay`, rate: ratePct(mid.annualRatePct), hi: false });
  }
  rows.push({ term: `${last.termMonths} ay`, rate: ratePct(last.annualRatePct), hi: false });
  return rows;
}

/** At most `max` tiers, evenly picked, always keeping the last (top) one. */
export function sampleTerms(terms: ProductTerm[], max: number): ProductTerm[] {
  const sorted = sortedTerms(terms);
  if (sorted.length <= max) return sorted;
  const out: ProductTerm[] = [];
  for (let i = 0; i < max; i++) {
    out.push(sorted[Math.round((i * (sorted.length - 1)) / (max - 1))]);
  }
  return out;
}

// ── Unit-price history ───────────────────────────────────────────────────

export const PERIODS: {
  id: PeriodId;
  /** Chip label in the editor. */
  label: string;
  /** Label over the figure. */
  title: string;
  /** Inside a sentence: "İRF payı {phrase} 18,4% artıb". */
  phrase: string;
}[] = [
  { id: "m1", label: "1 ay", title: "Son 1 ay", phrase: "son 1 ayda" },
  { id: "m3", label: "3 ay", title: "Son 3 ay", phrase: "son 3 ayda" },
  { id: "ytd", label: "İlin əvvəlindən", title: "İlin əvvəlindən", phrase: "ilin əvvəlindən" },
  { id: "y1", label: "1 il", title: "Son 1 il", phrase: "son 1 ildə" },
  { id: "all", label: "Başlanğıcdan", title: "Başlanğıcdan bəri", phrase: "başlanğıcdan bəri" },
];

const DAY_MS = 86_400_000;

export function shiftIso(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

function lastOnOrBefore(nav: NavDot[], cutoffIso: string): NavDot | null {
  for (let i = nav.length - 1; i >= 0; i--) {
    if (nav[i].d <= cutoffIso) return nav[i];
  }
  return null;
}

/**
 * How far the unit price has moved over each period. The reference is the
 * last price recorded ON OR BEFORE the period's start — a period the
 * history doesn't reach back to is null, never measured from a younger
 * point (a three-month-old fund has no "1 il" figure to advertise).
 * İlin əvvəlindən measures from the previous year's last recorded price.
 */
export function navChanges(
  nav: NavDot[],
  current: number,
  todayIso: string,
): Record<PeriodId, PeriodFact | null> {
  const fact = (ref: NavDot | null): PeriodFact | null =>
    ref && ref.p > 0 && current > 0
      ? { pct: (current - ref.p) / ref.p, fromIso: ref.d }
      : null;
  const year = Number(todayIso.slice(0, 4));
  return {
    m1: fact(lastOnOrBefore(nav, shiftIso(todayIso, -30))),
    m3: fact(lastOnOrBefore(nav, shiftIso(todayIso, -90))),
    ytd: fact(lastOnOrBefore(nav, `${year - 1}-12-31`)),
    y1: fact(lastOnOrBefore(nav, shiftIso(todayIso, -365))),
    all: nav.length > 1 ? fact(nav[0]) : null,
  };
}

/**
 * About `cap` points for the drawn line: evenly spread by position, always
 * with the first and the newest price, plus every day named in `keep` —
 * the reference days the period changes are measured from. Drop one of
 * those and a "son 1 il" chart would start a month after the price its
 * own percentage is counted from.
 */
export function thinNav(
  nav: NavDot[],
  cap: number,
  keep: ReadonlySet<string> = new Set(),
): NavDot[] {
  if (nav.length <= cap || cap < 2) return nav;
  const picked = new Set<number>();
  for (let i = 0; i < cap; i++) {
    picked.add(Math.round((i * (nav.length - 1)) / (cap - 1)));
  }
  nav.forEach((p, i) => {
    if (keep.has(p.d)) picked.add(i);
  });
  return [...picked].sort((a, b) => a - b).map((i) => nav[i]);
}

// ── Holdings ─────────────────────────────────────────────────────────────

export type HoldingLite = {
  sector: string | null;
  percent: number;
  isCash: boolean;
};

export const CASH_SECTOR = "Nağd pul";
export const OTHER_SECTOR = "Digər";

/**
 * Sector weights for the portfolio donut: the `max` largest named sectors,
 * everything else folded into "Digər", normalised to sum to 1. Weights
 * only — a poster never carries an amount.
 */
export function sectorSlices(
  rows: HoldingLite[],
  max = 5,
): { slices: SectorSlice[]; sectorCount: number } {
  const byName = new Map<string, number>();
  for (const r of rows) {
    if (!(r.percent > 0)) continue;
    const name = r.isCash ? CASH_SECTOR : r.sector?.trim() || OTHER_SECTOR;
    byName.set(name, (byName.get(name) ?? 0) + r.percent);
  }
  const total = [...byName.values()].reduce((s, v) => s + v, 0);
  if (!(total > 0)) return { slices: [], sectorCount: 0 };

  const named = [...byName.entries()]
    .filter(([name]) => name !== OTHER_SECTOR)
    .sort((a, b) => b[1] - a[1]);
  const kept = named.slice(0, max);
  const otherPct =
    (byName.get(OTHER_SECTOR) ?? 0) +
    named.slice(max).reduce((s, [, v]) => s + v, 0);

  const slices = kept.map(([name, v]) => ({ name, pct: v / total }));
  if (otherPct > 0) slices.push({ name: OTHER_SECTOR, pct: otherPct / total });
  return {
    slices,
    sectorCount: named.filter(([name]) => name !== CASH_SECTOR).length,
  };
}

// ── Bank ─────────────────────────────────────────────────────────────────

/**
 * Free liquidity as a share of the money the bank has raised — the same
 * ratio the public /ismayilbank page prints (deposits and bond proceeds
 * against loans handed out). null when nothing has been raised.
 */
export function liquidityRatioPct(
  depositsAzn: number,
  bondFundingAzn: number,
  loansAzn: number,
): number | null {
  const funding = depositsAzn + bondFundingAzn;
  if (!(funding > 0)) return null;
  return ((funding - loansAzn) / funding) * 100;
}
