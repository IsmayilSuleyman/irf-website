import YahooFinance from "yahoo-finance2";
import { isBondRowSymbol } from "@/lib/fundBonds";
import { DEPOSIT_SYMBOL } from "@/lib/fundDeposits";

const yahooFinance = new YahooFinance({ suppressNotices: ["yahooSurvey"] });

// Quotes get a client of their own: they ask Yahoo for fulldayChange(Percent),
// which yahoo-finance2's schema doesn't list. validateOptions:false (per call)
// lets the names through; logOptionsErrors:false keeps the schema complaint —
// a ~200 KB dump — out of the logs on every call. Only the quote module needs
// Yahoo's crumb, so the second client costs no extra handshake, and the chart
// calls above keep full validation logging.
const yahooQuotes = new YahooFinance({
  suppressNotices: ["yahooSurvey"],
  validation: { logOptionsErrors: false },
});

// Extended-hours (pre/after-market and night-session) quotes from Yahoo
// Finance for the Watchlist symbols. Yahoo has no official API;
// yahoo-finance2 handles the cookie/crumb dance for the quote endpoint.

export type ExtendedQuote = {
  symbol: string;
  marketState: string | null; // PRE | REGULAR | POST | POSTPOST | CLOSED ...
  regularMarketPrice: number | null;
  regularMarketPreviousClose: number | null;
  /** Epoch ms of the last regular-session print — outside regular hours,
   *  the close every extended print is measured from. */
  regularMarketTimeMs: number | null;
  preMarketPrice: number | null;
  preMarketChangePercent: number | null;
  postMarketPrice: number | null;
  postMarketChangePercent: number | null;
  /** Epoch ms of the pre/post print — the honest "as of" for a figure that
   *  may be hours old on a weekend. Null when Yahoo omits it. */
  preMarketTimeMs: number | null;
  postMarketTimeMs: number | null;
  /** Yahoo's extendedMarket* fields — documented by yahoo-finance2 as the
   *  current extended session, but never populated when probed (night of
   *  2026-12-09/10). Kept so a timestamped night print is picked up if Yahoo
   *  starts sending one. sessionPricing.nightPrintOf decides whether a print
   *  belongs to the current night. */
  overnightPrice: number | null;
  overnightChangePercent: number | null;
  overnightTimeMs: number | null;
  /** Yahoo's "full day" move: its latest trade across every session (pre,
   *  regular, after-market, night) minus the close before the current
   *  trading day, and that move in percent. Undocumented and untimed, but
   *  the only place Yahoo carries night-session prices (probed 2026-12-10).
   *  Read through sessionPricing.fulldayPriceOf, which checks the base. */
  fulldayChange: number | null;
  fulldayChangePercent: number | null;
};

// Sheet symbols are free-form ("nvda", "OPEN", "BATS:DRAM", "BRK.B"); Yahoo
// wants a bare uppercase ticker: exchange prefixes stripped, dots (share
// classes) as dashes.
export function toYahooSymbol(raw: string): string {
  return raw.trim().toUpperCase().replace(/^.*:/, "").replace(/\./g, "-");
}

// Placeholder rows in the sheet that are not tickers (Yahoo would happily
// match "CASH" to a real NASDAQ stock).
const NON_TICKERS = new Set(["CASH", DEPOSIT_SYMBOL]);

export function isTickerSymbol(raw: string): boolean {
  const s = toYahooSymbol(raw);
  return s.length > 0 && !NON_TICKERS.has(s) && !isBondRowSymbol(s);
}

const numOrNull = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export type DailyClose = { t: string; close: number }; // t = "YYYY-MM-DD"

/**
 * Daily closes for one symbol going back `days` calendar days, ascending.
 * Used for the momentum board's SPY reference returns.
 */
export async function getDailyCloses(
  symbol: string,
  days: number,
): Promise<DailyClose[]> {
  const period2 = new Date();
  const period1 = new Date(period2.getTime() - days * 86_400_000);
  const res = (await yahooFinance.chart(
    toYahooSymbol(symbol),
    { period1, period2, interval: "1d" },
    { validateResult: false },
  )) as unknown as { quotes?: Array<{ date?: unknown; close?: unknown }> };

  const out: DailyClose[] = [];
  for (const q of res?.quotes ?? []) {
    const close = Number(q?.close);
    const d =
      q?.date instanceof Date ? q.date : new Date(String(q?.date ?? ""));
    if (!Number.isFinite(close) || close <= 0 || Number.isNaN(d.getTime()))
      continue;
    out.push({ t: d.toISOString().slice(0, 10), close });
  }
  out.sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
  return out;
}

/**
 * The latest session's intraday closes (15-minute bars) for one symbol —
 * the ticker tiles' sparkline. "Latest session" is the last trading day
 * present in the feed, grouped in the exchange's own timezone (meta
 * gmtoffset), so a Saturday render still shows Friday's curve and 24/7
 * instruments (BTC-USD) show their current UTC day. [] on any failure.
 */
export async function getIntradaySpark(symbol: string): Promise<number[]> {
  try {
    const res = (await yahooFinance.chart(
      toYahooSymbol(symbol),
      {
        period1: new Date(Date.now() - 3 * 86_400_000),
        interval: "15m",
      },
      { validateResult: false },
    )) as unknown as {
      meta?: { gmtoffset?: unknown };
      quotes?: Array<{ date?: unknown; close?: unknown }>;
    };
    const pts: Array<{ t: number; c: number }> = [];
    for (const q of res?.quotes ?? []) {
      const c = Number(q?.close);
      const d =
        q?.date instanceof Date ? q.date : new Date(String(q?.date ?? ""));
      if (!Number.isFinite(c) || c <= 0 || Number.isNaN(d.getTime())) continue;
      pts.push({ t: d.getTime(), c });
    }
    if (pts.length < 2) return [];
    pts.sort((a, b) => a.t - b.t);
    const offMs = (Number(res?.meta?.gmtoffset) || 0) * 1000;
    const dayOf = (ms: number) => Math.floor((ms + offMs) / 86_400_000);
    const lastDay = dayOf(pts[pts.length - 1].t);
    return pts.filter((p) => dayOf(p.t) === lastDay).map((p) => p.c);
  } catch {
    return [];
  }
}

export type IndexSnapshot = { price: number; allTimeHigh: number };

/**
 * Current price and all-time high for an index symbol, from monthly bars'
 * intraday highs since 1990. Feeds the investment policy's S&P-drawdown
 * trigger (lib/marketSignals).
 */
export async function getIndexSnapshot(
  symbol: string,
): Promise<IndexSnapshot | null> {
  try {
    const res = (await yahooFinance.chart(
      toYahooSymbol(symbol),
      { period1: new Date("1990-01-01T00:00:00Z"), interval: "1mo" },
      { validateResult: false },
    )) as unknown as {
      meta?: { regularMarketPrice?: unknown };
      quotes?: Array<{ high?: unknown; close?: unknown }>;
    };
    let ath = 0;
    let lastClose = 0;
    for (const q of res?.quotes ?? []) {
      const high = Number(q?.high);
      const close = Number(q?.close);
      if (Number.isFinite(high) && high > ath) ath = high;
      if (Number.isFinite(close) && close > 0) lastClose = close;
    }
    const metaPrice = Number(res?.meta?.regularMarketPrice);
    const price =
      Number.isFinite(metaPrice) && metaPrice > 0 ? metaPrice : lastClose;
    if (!(price > 0) || !(ath > 0)) return null;
    return { price, allTimeHigh: Math.max(ath, price) };
  } catch {
    return null;
  }
}

// Everything ExtendedQuote reads, requested by name so the newer
// night-session fields are asked for explicitly rather than left to Yahoo's
// default set. Yahoo keeps a session's fields in the quote after it ends
// (this morning's pre-market during the after-market, yesterday's
// after-market during the pre-market), which is why lib/sessionPricing only
// trusts prints newer than the close. fulldayChange must be NAMED to come
// back live: without it Yahoo still sends fullday*, but frozen at the
// after-market close.
const QUOTE_FIELDS = [
  "symbol",
  "marketState",
  "regularMarketPrice",
  "regularMarketPreviousClose",
  "regularMarketTime",
  "preMarketPrice",
  "preMarketChangePercent",
  "preMarketTime",
  "postMarketPrice",
  "postMarketChangePercent",
  "postMarketTime",
  "extendedMarketPrice",
  "extendedMarketChangePercent",
  "extendedMarketTime",
  "fulldayChange",
  "fulldayChangePercent",
] as const;

/** Fetch quotes for many symbols in one call; keyed by Yahoo symbol. */
export async function getExtendedQuotes(
  symbols: string[],
): Promise<Map<string, ExtendedQuote>> {
  const map = new Map<string, ExtendedQuote>();
  const unique = [...new Set(symbols.map(toYahooSymbol).filter(Boolean))];
  if (unique.length === 0) return map;

  // validateResult: false — Yahoo adds/renames fields often; we only read a
  // handful of well-established ones and coerce them defensively.
  // validateOptions: false — fullday* aren't in yahoo-finance2's field list.
  const results = (await yahooQuotes.quote(
    unique,
    { fields: [...QUOTE_FIELDS] },
    { validateResult: false, validateOptions: false },
  )) as unknown as Array<Record<string, unknown>>;

  for (const q of results ?? []) {
    const symbol = String(q.symbol ?? "");
    if (!symbol) continue;
    map.set(symbol, {
      symbol,
      marketState: q.marketState == null ? null : String(q.marketState),
      regularMarketPrice: numOrNull(q.regularMarketPrice),
      regularMarketPreviousClose: numOrNull(q.regularMarketPreviousClose),
      regularMarketTimeMs: epochMsOrNull(q.regularMarketTime),
      preMarketPrice: numOrNull(q.preMarketPrice),
      preMarketChangePercent: numOrNull(q.preMarketChangePercent),
      postMarketPrice: numOrNull(q.postMarketPrice),
      postMarketChangePercent: numOrNull(q.postMarketChangePercent),
      preMarketTimeMs: epochMsOrNull(q.preMarketTime),
      postMarketTimeMs: epochMsOrNull(q.postMarketTime),
      overnightPrice: numOrNull(q.extendedMarketPrice),
      overnightChangePercent: numOrNull(q.extendedMarketChangePercent),
      overnightTimeMs: epochMsOrNull(q.extendedMarketTime),
      fulldayChange: numOrNull(q.fulldayChange),
      fulldayChangePercent: numOrNull(q.fulldayChangePercent),
    });
  }
  return map;
}

// yahoo-finance2 parses quote times into Date objects; raw payloads carry
// epoch seconds. Accept both, return epoch ms.
function epochMsOrNull(v: unknown): number | null {
  if (v instanceof Date) {
    const t = v.getTime();
    return Number.isFinite(t) ? t : null;
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n < 10_000_000_000 ? n * 1000 : n;
}
