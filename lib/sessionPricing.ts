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
  | "regularMarketTimeMs"
  | "preMarketPrice"
  | "preMarketTimeMs"
  | "postMarketPrice"
  | "postMarketTimeMs"
  | "overnightPrice"
  | "overnightTimeMs"
>;

/** One extended-hours print: the price and when it traded (null when
 *  Yahoo omitted the time). */
export type SessionPrint = { price: number; timeMs: number | null };

const usable = (price: number | null): price is number =>
  price != null && Number.isFinite(price) && price > 0;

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
 * null: newer than the last 20:00 ET. Yahoo sends it in its overnight
 * (extendedMarket*) fields; an after-market field stamped after 20:00 is a
 * night print too — the after-market itself ends at 20:00.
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
 * print from tonight (until the first one arrives, or if Yahoo sends none,
 * the after-market close simply holds — "closed"). A pre window whose
 * quotes haven't flipped yet (04:00 ET boundary) rides the night session
 * that just ended, else the after-market close. Null means no extended
 * pricing applies (regular session, or a post window whose quotes
 * disagree).
 */
export function effectiveSessionMode(
  quotes: (PrintFields & Pick<ExtendedQuote, "marketState">)[],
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
