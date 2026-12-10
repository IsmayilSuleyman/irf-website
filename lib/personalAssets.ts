import { unstable_cache } from "next/cache";
import { USD_TO_AZN } from "@/lib/portfolio";
import {
  getDailyCloses,
  getExtendedQuotes,
  getIntradaySpark,
  type DailyClose,
} from "@/lib/yahoo";
import type { AssetTransaction } from "@/lib/sheets";
import type { ExtendedMode } from "@/lib/marketHours";
import { effectiveSessionMode, sessionPriceOf } from "@/lib/sessionPricing";
import { parseSheetDateMs } from "@/lib/sheetDates";
import {
  dailySparkWindows,
  detailSparkWindows,
  FIVE_YEAR_DAYS,
  toSpark,
  YEAR_DAYS,
  type RowSparkSet,
} from "@/lib/sparkRanges";

// The personal ETF desk: holders (everyone but İsmayıl) buy SPY/IBIT/GLDM/
// SIVR through İsmayıl — orders are agreed verbally, outside the app — and
// the Aktivlər sheet tab is the ledger. This module folds that ledger into
// live-valued positions, kept fully separate from İRF pays.

export const PURCHASABLE_ASSETS = [
  { key: "sp500", symbol: "SPY", label: "S&P 500" },
  { key: "btc", symbol: "IBIT", label: "Bitcoin" },
  { key: "gold", symbol: "GLDM", label: "Qızıl" },
  { key: "silver", symbol: "SIVR", label: "Gümüş" },
] as const;

export type AssetQuote = {
  priceUsd: number | null;
  prevCloseUsd: number | null;
  /** The extended session's price, when one is on (overnight carries the
   *  persisted after-market close) — the ETF book breathes 24/7 like the
   *  İRF slice beside it. */
  extPriceUsd: number | null;
  /** Which extended window extPriceUsd came from; null during regular
   *  hours or when the window carried no print for this symbol. */
  sessionMode: ExtendedMode | null;
};

export type AssetPosition = {
  symbol: string;
  /** Display name; falls back to the ticker for symbols outside the base set. */
  label: string;
  /** assetIcons key, when the symbol is one of the base four. */
  iconKey: string | null;
  units: number;
  avgBuyUsd: number | null;
  costBasisAzn: number;
  /** The live price the position is valued at — the extended session's
   *  print when one is on, the regular price otherwise. */
  priceUsd: number | null;
  valueAzn: number | null;
  dayChangePct: number | null;
  dayChangeAzn: number | null;
  totalPnlAzn: number | null;
  totalPnlPct: number | null;
  /** The extended session behind priceUsd, if any — the session glyph. */
  sessionMode: ExtendedMode | null;
};

// Same holder-name normalization the bazar uses to match sheet names.
const norm = (s: string) =>
  s.trim().toLocaleLowerCase("az-AZ").replace(/\s+/g, " ");

const metaOf = (symbol: string) =>
  PURCHASABLE_ASSETS.find((a) => a.symbol === symbol) ?? null;

// One shared 60s cache per symbol set (public market data; entries as
// tuples because Maps don't survive the cache serialization). v2: the
// entries grew ext-session fields — a fresh key so a stale-shape cache
// entry can't deserialize into the new reads.
const getCachedAssetQuotes = unstable_cache(
  async (symbols: string[]): Promise<Array<[string, AssetQuote]>> => {
    const map = await getExtendedQuotes(symbols);
    // Yahoo already sends the pre/post fields with every quote — the same
    // window guard the İRF fold uses picks which one applies right now.
    const mode = effectiveSessionMode([...map.values()]);
    return symbols.map((s) => {
      const q = map.get(s);
      const extPriceUsd =
        q != null && mode != null ? sessionPriceOf(q, mode) : null;
      return [
        s,
        {
          priceUsd: q?.regularMarketPrice ?? null,
          prevCloseUsd: q?.regularMarketPreviousClose ?? null,
          extPriceUsd,
          sessionMode: extPriceUsd != null ? mode : null,
        },
      ];
    });
  },
  ["personal-asset-quotes-v2"],
  { revalidate: 60 },
);

/**
 * Live quotes for the given tickers, keyed by symbol; {} on failure so a
 * Yahoo outage degrades to unvalued positions, never a broken page.
 */
export async function getAssetQuotes(
  symbols: string[],
): Promise<Record<string, AssetQuote>> {
  const unique = [...new Set(symbols.map((s) => s.trim().toUpperCase()))]
    .filter(Boolean)
    .sort();
  if (unique.length === 0) return {};
  try {
    const entries = await Promise.race([
      getCachedAssetQuotes(unique),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("yahoo asset quote timeout")), 4000),
      ),
    ]);
    return Object.fromEntries(entries);
  } catch (err) {
    console.error("[personal-assets] quote fetch failed:", err);
    return {};
  }
}

/**
 * Fold one holder's ledger rows into live-valued positions. Buys accumulate
 * the market cost at their fill price and the PAID basis from col G (blank
 * G = market fill; 0 = gift). Sells release units and both bases at the
 * running average — standard cost-basis accounting, col G ignored on sales.
 * Dust below 1e-9 units drops out. P&L runs against the paid basis, so a
 * gifted position counts its whole value as gain.
 */
export function buildAssetPositions(
  holderName: string,
  txs: AssetTransaction[],
  quotes: Record<string, AssetQuote>,
): AssetPosition[] {
  const mine = txs.filter((t) => norm(t.holderName) === norm(holderName));
  const acc = new Map<
    string,
    { units: number; costUsd: number; paidAzn: number }
  >();
  for (const t of mine) {
    const a = acc.get(t.symbol) ?? { units: 0, costUsd: 0, paidAzn: 0 };
    if (t.units >= 0) {
      a.units += t.units;
      a.costUsd += t.units * t.priceUsd;
      a.paidAzn += t.paidAzn ?? t.units * t.priceUsd * USD_TO_AZN;
    } else {
      const sellUnits = Math.min(-t.units, a.units);
      if (a.units > 0) {
        const frac = sellUnits / a.units;
        a.costUsd -= a.costUsd * frac;
        a.paidAzn -= a.paidAzn * frac;
      }
      a.units -= sellUnits;
    }
    acc.set(t.symbol, a);
  }

  const out: AssetPosition[] = [];
  for (const [symbol, a] of acc) {
    if (a.units <= 1e-9) continue;
    const meta = metaOf(symbol);
    const q = quotes[symbol];
    // Session price first: outside regular hours the position is worth what
    // the extended tape says, same as the İRF slice beside it. Day change
    // keeps its "vs previous close" meaning either way.
    const price = q?.extPriceUsd ?? q?.priceUsd ?? null;
    const prev = q?.prevCloseUsd ?? null;
    const avgBuyUsd = a.units > 0 ? a.costUsd / a.units : null;
    const costBasisAzn = a.paidAzn;
    const valueAzn = price != null ? a.units * price * USD_TO_AZN : null;
    out.push({
      symbol,
      label: meta?.label ?? symbol,
      iconKey: meta?.key ?? null,
      units: a.units,
      avgBuyUsd,
      costBasisAzn,
      priceUsd: price,
      valueAzn,
      dayChangePct:
        price != null && prev != null && prev > 0 ? price / prev - 1 : null,
      dayChangeAzn:
        price != null && prev != null
          ? a.units * (price - prev) * USD_TO_AZN
          : null,
      sessionMode: q?.extPriceUsd != null ? (q.sessionMode ?? null) : null,
      totalPnlAzn: valueAzn != null ? valueAzn - costBasisAzn : null,
      totalPnlPct:
        valueAzn != null && costBasisAzn > 0
          ? valueAzn / costBasisAzn - 1
          : null,
    });
  }
  out.sort((x, y) => (y.valueAzn ?? 0) - (x.valueAzn ?? 0));
  return out;
}

export type AssetHolderSummary = {
  name: string;
  /** Live value of the holder's ETF book, AZN. */
  valueAzn: number;
  /** Paid basis (col G) locked behind their open positions, AZN. */
  paidAzn: number;
};

/**
 * Every holder's ETF book — the fund view's "Digər Aktivlər Sahibləri" card
 * and the İsmayılBank reserve read from this. Names keep their first-seen
 * sheet casing; holders whose positions netted to zero drop out.
 */
export function buildAssetHolderSummaries(
  txs: AssetTransaction[],
  quotes: Record<string, AssetQuote>,
): AssetHolderSummary[] {
  const byName = new Map<string, string>();
  for (const t of txs) {
    const k = norm(t.holderName);
    if (!byName.has(k)) byName.set(k, t.holderName);
  }
  const out: AssetHolderSummary[] = [];
  for (const display of byName.values()) {
    const positions = buildAssetPositions(display, txs, quotes);
    if (positions.length === 0) continue;
    out.push({
      name: display,
      valueAzn: positions.reduce((s, p) => s + (p.valueAzn ?? 0), 0),
      paidAzn: positions.reduce((s, p) => s + p.costBasisAzn, 0),
    });
  }
  out.sort((a, b) => b.valueAzn - a.valueAzn);
  return out;
}

/**
 * The İsmayılBank reserve backing all open ETF positions: the summed paid
 * basis across every holder. It sits at the bank as a non-interest,
 * untouchable deposit-like reserve — and by construction it never enters
 * the bank's lendable funding (deposits + bond proceeds), so credit
 * capacity can't reach it.
 */
export function computeAssetReserveAzn(txs: AssetTransaction[]): number {
  return buildAssetHolderSummaries(txs, {}).reduce((s, h) => s + h.paidAzn, 0);
}

// Daily closes per symbol for the chart overlay; closes change once a day,
// so a 1h cache is plenty. Failures read as "no history" and the overlay
// falls back to valuing that symbol at cost.
const getCachedDailyCloses = unstable_cache(
  async (symbol: string, days: number): Promise<DailyClose[]> => {
    try {
      return await getDailyCloses(symbol, days);
    } catch (err) {
      console.error(
        `[personal-assets] closes fetch failed for ${symbol}:`,
        err,
      );
      return [];
    }
  },
  ["personal-asset-closes"],
  { revalidate: 3600 },
);

// The latest session's intraday curve per symbol, for the Günlük window —
// 15-minute bars, so the ticker strip's 5-minute cadence loses nothing.
// getIntradaySpark already degrades to [] on any failure.
const getCachedIntradaySpark = unstable_cache(
  async (symbol: string): Promise<number[]> => getIntradaySpark(symbol),
  ["personal-asset-intraday-spark"],
  { revalidate: 300 },
);

// Sparklines are decoration: a Yahoo call still hanging after this leaves
// its window empty for this render (the cached fetch keeps running and
// serves the next one) — the dashboard never waits on it, the same 4s the
// quote and ticker fetches allow.
const SPARK_TIMEOUT_MS = 4000;
function orEmptyAfterTimeout<T>(p: Promise<T[]>): Promise<T[]> {
  return Promise.race([
    p,
    new Promise<T[]>((resolve) =>
      setTimeout(() => resolve([]), SPARK_TIMEOUT_MS),
    ),
  ]).catch(() => []);
}

/**
 * The Aktivlərim and Fond Portfeli row sparklines' three windows per
 * symbol. One year of daily closes serves both Yarımillik and İllik; the
 * Günlük curve comes from `intraday` when the caller already holds it
 * (Fond Portfeli reuses the ticker strip's holdings sparks), else — or
 * when that map lacks the symbol, e.g. the strip timed out — from its own
 * 5-minute cache. A failed or slow symbol is just an empty window.
 */
export async function getAssetRowSparks(
  symbols: string[],
  intraday?: Record<string, number[]>,
  /** Also build the drill-down chart's 1 AY / 3 AY / 5 İL windows (Fond
   *  Portfeli only — Aktivlərim has no drill-down to spend payload on).
   *  5 İL is its own fetch, so a slow one only blanks that window. */
  detail = false,
): Promise<Record<string, RowSparkSet>> {
  const unique = [...new Set(symbols.map((s) => s.trim().toUpperCase()))]
    .filter(Boolean)
    .sort();
  const nowMs = Date.now();
  const entries = await Promise.all(
    unique.map(async (s) => {
      const known = intraday?.[s];
      const [closes, day, fiveCloses] = await Promise.all([
        orEmptyAfterTimeout(getCachedDailyCloses(s, YEAR_DAYS + 7)),
        known && known.length > 1
          ? known
          : orEmptyAfterTimeout(getCachedIntradaySpark(s)),
        detail
          ? orEmptyAfterTimeout(getCachedDailyCloses(s, FIVE_YEAR_DAYS + 7))
          : Promise.resolve([] as DailyClose[]),
      ]);
      const yearPoints = closes.map((c) => ({ t: c.t, v: c.close }));
      const set: RowSparkSet = {
        day: toSpark(day),
        ...dailySparkWindows(yearPoints, nowMs),
        ...(detail
          ? detailSparkWindows(
              yearPoints,
              fiveCloses.map((c) => ({ t: c.t, v: c.close })),
              nowMs,
            )
          : {}),
      };
      return [s, set] as const;
    }),
  );
  return Object.fromEntries(entries);
}

/**
 * About a year of daily closes per symbol, ascending — the poster studio's
 * asset charts and 1-year change. Same hourly cache and 4s cut-off as the
 * row sparks: a slow symbol is just an empty series.
 */
export async function getAssetYearCloses(
  symbols: string[],
): Promise<Record<string, DailyClose[]>> {
  const entries = await Promise.all(
    symbols.map(
      async (s) =>
        [s, await orEmptyAfterTimeout(getCachedDailyCloses(s, YEAR_DAYS + 7))] as const,
    ),
  );
  return Object.fromEntries(entries);
}

export type AssetOverlayPoint = { valueAzn: number; investedAzn: number };

/**
 * The holder's ETF book valued at each requested date (ISO YYYY-MM-DD keys),
 * for adding onto the İRF value chart so the Tarixçə headline, the plotted
 * series and Aktivlərim's total all describe the same personal book. null
 * when the holder has no ledger rows. Dates before a symbol's first close
 * (or symbols whose history fetch fails) are valued at cost.
 */
export async function getAssetValueOverlay(
  holderName: string,
  txs: AssetTransaction[],
  dates: string[],
): Promise<Record<string, AssetOverlayPoint> | null> {
  const mine = txs.filter((t) => norm(t.holderName) === norm(holderName));
  if (mine.length === 0 || dates.length === 0) return null;

  // Ledger dates parse through parseSheetDateMs (day-first "14.05.2026"
  // included). A row whose date can't be read anchors at the NEWEST
  // requested date: the chart never backfills ownership it can't prove —
  // a mis-typed date used to show the position months before its real buy —
  // while the final point still matches the Aktivlərim headline.
  const dayEndOf = (date: string) => new Date(`${date}T23:59:59Z`).getTime();
  const anchorMs = Math.max(
    ...dates.map(dayEndOf).filter((n) => Number.isFinite(n)),
    0,
  );
  const rows = mine.map((t) => {
    const ms = parseSheetDateMs(t.date);
    if (ms == null) {
      console.error(
        `[personal-assets] unreadable ledger date "${t.date}" (${t.holderName}/${t.symbol}) — counted only at the newest chart point`,
      );
    }
    return { t, ms: ms ?? anchorMs };
  });
  const earliest = Math.min(...rows.map((r) => r.ms));
  const days = Math.min(
    2000,
    Math.max(30, Math.ceil((Date.now() - Math.max(earliest, 0)) / 86_400_000) + 7),
  );
  const symbols = [...new Set(mine.map((t) => t.symbol))].sort();
  const closesBySymbol = new Map<string, DailyClose[]>();
  await Promise.all(
    symbols.map(async (s) => {
      closesBySymbol.set(s, await getCachedDailyCloses(s, days));
    }),
  );

  // Closes come back ascending; the last one at or before the date wins.
  const closeAtOrBefore = (symbol: string, date: string): number | null => {
    const closes = closesBySymbol.get(symbol) ?? [];
    let best: number | null = null;
    for (const c of closes) {
      if (c.t <= date) best = c.close;
      else break;
    }
    return best;
  };

  const out: Record<string, AssetOverlayPoint> = {};
  for (const date of dates) {
    const dayEnd = dayEndOf(date);
    // Same fold as buildAssetPositions: market cost for pricing fallbacks,
    // PAID basis (col G, gifts = 0) for the Maya dəyəri overlay.
    const held = new Map<
      string,
      { units: number; costUsd: number; paidAzn: number }
    >();
    for (const { t, ms } of rows) {
      if (ms > dayEnd) continue;
      const a = held.get(t.symbol) ?? { units: 0, costUsd: 0, paidAzn: 0 };
      if (t.units >= 0) {
        a.units += t.units;
        a.costUsd += t.units * t.priceUsd;
        a.paidAzn += t.paidAzn ?? t.units * t.priceUsd * USD_TO_AZN;
      } else {
        const sellUnits = Math.min(-t.units, a.units);
        if (a.units > 0) {
          const frac = sellUnits / a.units;
          a.costUsd -= a.costUsd * frac;
          a.paidAzn -= a.paidAzn * frac;
        }
        a.units -= sellUnits;
      }
      held.set(t.symbol, a);
    }
    let valueAzn = 0;
    let investedAzn = 0;
    for (const [symbol, a] of held) {
      if (a.units <= 1e-9) continue;
      const close = closeAtOrBefore(symbol, date);
      const px = close ?? (a.units > 0 ? a.costUsd / a.units : 0);
      valueAzn += a.units * px * USD_TO_AZN;
      investedAzn += a.paidAzn;
    }
    out[date] = { valueAzn, investedAzn };
  }
  return out;
}
