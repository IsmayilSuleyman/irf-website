import { currentUsSession, type ExtendedMode } from "@/lib/marketHours";
import { effectiveSessionMode, sessionPriceOf } from "@/lib/sessionPricing";
import type { DailyClose, ExtendedQuote } from "@/lib/yahoo";

// İsmayılBank's gold offer, live. AzerGold prints its sale and buyback
// prices once a day; our offer (their midpoint) is that day's anchor, and
// from there it rides GLDM: offer × GLDM now ÷ GLDM's close before
// AzerGold's table date. So the offer moves exactly as much as gold has
// moved since the AzerGold prices were set, and snaps back to the plain
// midpoint each morning AzerGold publishes a fresh table.
//
// Client-safe: no server imports, so the ticking card can share the math.

export const GOLD_LINK_SYMBOL = "GLDM";

export type GoldLiveQuote = {
  /** GLDM right now: the extended-session print (pre, post, night, or the
   *  after-market close while closed), the regular-session price
   *  otherwise. */
  priceUsd: number;
  /** The extended window behind priceUsd; null during regular hours. */
  mode: ExtendedMode | null;
};

/** The price a GLDM quote carries right now (same session rules as the
 *  ETF desk and the İRF fold). Null when Yahoo sent nothing usable. */
export function goldLiveQuoteOf(
  q: ExtendedQuote | null | undefined,
  now = new Date(),
): GoldLiveQuote | null {
  if (!q) return null;
  const mode = effectiveSessionMode([q], now);
  const ext = mode != null ? sessionPriceOf(q, mode, now) : null;
  if (ext != null && ext > 0) return { priceUsd: ext, mode };
  const reg = q.regularMarketPrice;
  return reg != null && reg > 0 ? { priceUsd: reg, mode: null } : null;
}

// "YYYY-MM-DD" and minutes-past-midnight on the New York wall clock.
function easternClock(now: Date): { dateIso: string; minutes: number } {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  const hour = parseInt(get("hour"), 10) % 24;
  return {
    dateIso: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: hour * 60 + parseInt(get("minute"), 10),
  };
}

/**
 * GLDM's anchor for an AzerGold table dated `tableDateIso`: the last
 * finished regular-session close dated before it. AzerGold's buyback is
 * the central bank's daily metal rate (+2%), set off the previous day's
 * gold price — so a table dated Tuesday matches Monday's close, and a
 * Monday table matches Friday's. A session still running in New York
 * (Baku's small hours) isn't a close yet and is skipped.
 */
export function anchorCloseBefore(
  closes: DailyClose[],
  tableDateIso: string,
  now = new Date(),
): number | null {
  const et = easternClock(now);
  const stillRunning = (t: string) => t === et.dateIso && et.minutes < 16 * 60;
  for (let i = closes.length - 1; i >= 0; i--) {
    const c = closes[i];
    if (c.t >= tableDateIso || stillRunning(c.t)) continue;
    return c.close > 0 ? c.close : null;
  }
  return null;
}

/** Our per-piece offer moved by GLDM since the anchor, to the qəpik. */
export function liveOfferAzn(
  baseOfferAzn: number,
  liveUsd: number | null,
  anchorUsd: number | null,
): number {
  if (
    liveUsd == null ||
    anchorUsd == null ||
    !(liveUsd > 0) ||
    !(anchorUsd > 0)
  ) {
    return baseOfferAzn;
  }
  return Math.round(baseOfferAzn * (liveUsd / anchorUsd) * 100) / 100;
}

/** What the card needs at render: the anchor and GLDM's price then. */
export type GoldLiveInit = {
  anchorUsd: number;
  priceUsd: number | null;
  mode: ExtendedMode | null;
};

/** Today's date in Baku, "YYYY-MM-DD" — the anchor date when AzerGold's
 *  table carried no readable date. */
export function bakuDateIso(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Baku",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Null (a static offer) when no anchor close can be found. */
export function goldLiveInitOf(
  closes: DailyClose[] | null,
  quote: GoldLiveQuote | null,
  tableDateIso: string | null,
  now = new Date(),
): GoldLiveInit | null {
  const anchorUsd = closes
    ? anchorCloseBefore(closes, tableDateIso ?? bakuDateIso(now), now)
    : null;
  if (anchorUsd == null) return null;
  return {
    anchorUsd,
    priceUsd: quote?.priceUsd ?? null,
    mode: quote?.mode ?? null,
  };
}

/** How often the card re-reads GLDM: every second while it can trade
 *  (pre/regular/post and the 23/5 night session), every 30s while the
 *  market is closed (the 20:00–21:00 pause, weekends, holidays) and the
 *  after-market close just sits there. */
export function goldPollMs(now = new Date()): number {
  return currentUsSession(now) === "closed" ? 30_000 : 1_000;
}
