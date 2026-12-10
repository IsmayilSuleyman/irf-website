import {
  currentUsSession,
  lastUsEveningMs,
  type ExtendedMode,
} from "@/lib/marketHours";
import type { ExtendedQuote } from "@/lib/yahoo";

// Shared session-price selection: which session a quote batch should be
// read with, and the print that session carries. The İRF fold
// (lib/extendedPortfolio), the personal ETF quotes (lib/personalAssets),
// the ticker strip and the gold offer all answer these questions HERE, so
// the paths cannot drift apart.

/**
 * Majority marketState of a batch — guards a stale-while-revalidate cache
 * serving a morning PRE snapshot during POST at session boundaries.
 */
export function batchMajorityState(
  quotes: Pick<ExtendedQuote, "marketState">[],
): "pre" | "post" | null {
  let preCount = 0;
  let postCount = 0;
  for (const q of quotes) {
    if (q.marketState === "PRE") preCount += 1;
    else if (q.marketState === "POST") postCount += 1;
  }
  const half = Math.max(1, Math.ceil(quotes.length / 2));
  return preCount >= half ? "pre" : postCount >= half ? "post" : null;
}

type PrintFields = Pick<
  ExtendedQuote,
  | "marketState"
  | "regularMarketPrice"
  | "regularMarketPreviousClose"
  | "regularMarketTimeMs"
  | "preMarketPrice"
  | "preMarketTimeMs"
  | "postMarketPrice"
  | "postMarketTimeMs"
  | "overnightPrice"
  | "overnightTimeMs"
  | "fulldayChange"
  | "fulldayChangePercent"
>;

/** One extended-hours print: the price and when it traded (null when
 *  Yahoo omitted the time). */
export type SessionPrint = { price: number; timeMs: number | null };

const usable = (price: number | null): price is number =>
  price != null && Number.isFinite(price) && price > 0;

/** Same price up to float noise: Yahoo's change fields are float32-ish
 *  (−5.5899963 for −5.59), so a price re-derived from them is a hair off. */
function samePrice(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(0.0001, Math.abs(b) * 1e-6);
}

/** How far (relative) the base recovered from Yahoo's full-day move may sit
 *  from the close it should be. Float noise is ~1e-7; a different base —
 *  Yahoo changing what it measures from — is a whole day's move. */
const FULLDAY_BASE_TOLERANCE = 0.0005;

/**
 * Yahoo's latest trade across every session (pre, regular, after-market and
 * the night), re-derived from its "full day" move — the only place Yahoo
 * carries night-session prices (probed 2026-12-10), with no trade time. The
 * move is measured from the close BEFORE the current trading day, which Yahoo
 * keeps in regularMarketPrice until that day's regular session prints (the
 * pre-market) and in regularMarketPreviousClose after it (the night). The
 * base is recovered from the percent and must match one of the two;
 * otherwise Yahoo has changed what it measures and the figure is ignored.
 * Null when absent, or flat (a zero move can't be checked).
 */
export function fulldayPriceOf(q: PrintFields): number | null {
  const change = q.fulldayChange;
  const pct = q.fulldayChangePercent;
  if (change == null || pct == null || !Number.isFinite(change) || !Number.isFinite(pct)) {
    return null;
  }
  if (change === 0 || pct === 0) return null;
  const base = change / (pct / 100);
  let close: number | null = null;
  let closest = FULLDAY_BASE_TOLERANCE;
  for (const c of [q.regularMarketPreviousClose, q.regularMarketPrice]) {
    if (!usable(c)) continue;
    const off = Math.abs(base / c - 1);
    if (off <= closest) {
      closest = off;
      close = c;
    }
  }
  if (close == null) return null;
  const price = close + change;
  return usable(price) ? price : null;
}

/** Yahoo states with a live session of their own: their prices are in that
 *  session's fields, and the full-day figure just mirrors them. */
const LIVE_STATES = new Set(["PRE", "REGULAR", "POST"]);

/**
 * True when a print came after the quote's last regular-session print
 * (the 16:00 close outside regular hours). Yahoo keeps stale pre/post
 * fields around — yesterday's after-market during today's pre-market,
 * this morning's pre-market after the close — and only prints since the
 * close describe the move the figures fold in. Unknown times pass.
 */
function sinceClose(q: PrintFields, timeMs: number | null): boolean {
  return (
    timeMs == null || q.regularMarketTimeMs == null || timeMs > q.regularMarketTimeMs
  );
}

/**
 * The quote's print from the running (or just-ended) night session, or
 * null. In order of trust:
 * - a print stamped after the last 20:00 ET: Yahoo's overnight
 *   (extendedMarket*) fields, or an after-market field stamped after 20:00
 *   (the after-market itself ends then);
 * - Yahoo's full-day price (fulldayPriceOf), untimed, once it has moved
 *   away from the symbol's after-market close — what Yahoo actually sends
 *   tonight. Only a symbol WITH a fresh after-market print qualifies: the
 *   full-day figure skips the 16:00 closing auction, so for a symbol that
 *   didn't trade after hours it can be the last trade BEFORE the auction —
 *   a day price, not a night one. And only while the quote is off-hours:
 *   in a live pre/regular/post session the figure is that session's price.
 */
export function nightPrintOf(
  q: PrintFields,
  now = new Date(),
): SessionPrint | null {
  const evening = lastUsEveningMs(now);
  if (usable(q.overnightPrice) && q.overnightTimeMs != null && q.overnightTimeMs > evening) {
    return { price: q.overnightPrice, timeMs: q.overnightTimeMs };
  }
  if (usable(q.postMarketPrice) && q.postMarketTimeMs != null && q.postMarketTimeMs > evening) {
    return { price: q.postMarketPrice, timeMs: q.postMarketTimeMs };
  }
  if (q.marketState != null && LIVE_STATES.has(q.marketState)) return null;
  const afterMarketClose =
    usable(q.postMarketPrice) &&
    q.postMarketTimeMs != null &&
    q.regularMarketTimeMs != null &&
    q.postMarketTimeMs > q.regularMarketTimeMs
      ? q.postMarketPrice
      : null;
  if (afterMarketClose == null) return null;
  const fullday = fulldayPriceOf(q);
  if (fullday != null && !samePrice(fullday, afterMarketClose)) {
    return { price: fullday, timeMs: null };
  }
  return null;
}

/**
 * The print the given session carries for one quote, or null. Pre and
 * post read their own fields; "closed" holds the after-market close; the
 * night session reads its own print and, for a symbol that hasn't traded
 * tonight (overnight liquidity is thin), the after-market close it still
 * stands at.
 */
export function sessionPrintOf(
  q: PrintFields,
  mode: ExtendedMode,
  now = new Date(),
): SessionPrint | null {
  const pick = (price: number | null, timeMs: number | null) =>
    usable(price) && sinceClose(q, timeMs) ? { price, timeMs } : null;
  switch (mode) {
    case "pre":
      return pick(q.preMarketPrice, q.preMarketTimeMs);
    case "post":
    case "closed":
      return pick(q.postMarketPrice, q.postMarketTimeMs);
    case "overnight":
      return nightPrintOf(q, now) ?? pick(q.postMarketPrice, q.postMarketTimeMs);
  }
}

/** The price the given session carries for one quote (see sessionPrintOf). */
export function sessionPriceOf(
  q: PrintFields,
  mode: ExtendedMode,
  now = new Date(),
): number | null {
  return sessionPrintOf(q, mode, now)?.price ?? null;
}

/**
 * The session this batch should actually be read with right now: the
 * wall-clock session, confirmed by the quotes. Pre/post need the batch's
 * majority marketState to agree; the night session needs at least one
 * print from tonight (nightPrintOf — until the first one arrives, the
 * after-market close simply holds: "closed"). A pre window whose quotes
 * haven't flipped yet (04:00 ET boundary) rides the night session that just
 * ended, else the after-market close. Null means no extended pricing
 * applies (regular session, or a post window whose quotes disagree).
 */
export function effectiveSessionMode(
  quotes: PrintFields[],
  now = new Date(),
): ExtendedMode | null {
  const expected = currentUsSession(now);
  if (!expected) return null;
  if (expected === "closed") return "closed";
  const nightTrading = () => quotes.some((q) => nightPrintOf(q, now) != null);
  if (expected === "overnight") return nightTrading() ? "overnight" : "closed";
  const majority = batchMajorityState(quotes);
  if (majority === expected) return expected;
  if (expected === "pre") return nightTrading() ? "overnight" : "closed";
  return null;
}
