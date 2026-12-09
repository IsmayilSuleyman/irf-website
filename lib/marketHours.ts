// US equity market clock (NYSE/NASDAQ), client-safe (no server imports).
// Since Sunday 2026-12-06 US equities trade 23/5:
//   day session   04:00–20:00 ET on trading days — pre-market 04:00–09:30,
//                 regular 09:30–16:00, after-market 16:00–20:00;
//   pause         20:00–21:00 ET (exchange maintenance);
//   night session 21:00–04:00 ET on the evening BEFORE each trading day:
//                 Sunday through Thursday nights, none on the eve of a
//                 holiday, one on the holiday evening itself.
// The official close is still 16:00 ET. Both the server fold
// (lib/extendedPortfolio) and client cadence logic read THIS module, so
// the two can never disagree about what "now" is. Half-day early closes
// (13:00) are treated as full days here — the quotes' own marketState
// guard absorbs the early close. Update the holiday list yearly.
export const US_MARKET_HOLIDAYS = new Set<string>([
  // 2026
  "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25",
  "2026-06-19", "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
  // 2027
  "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31",
  "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
]);

/**
 * The session the New York clock is in; null during regular trading
 * hours (the live regular delta covers those):
 *   pre       — pre-market, 04:00–09:30 ET;
 *   post      — after-market, 16:00–20:00 ET;
 *   overnight — the night session, 21:00–04:00 ET (live since 23/5);
 *   closed    — nothing trades: the 20:00–21:00 pause, the weekend
 *               (Friday 20:00 → Sunday 21:00) and market holidays. The
 *               last after-market close simply persists in the quotes.
 */
export type ExtendedMode = "pre" | "post" | "overnight" | "closed";

type EtDate = { y: number; mo: number; d: number };

// Wall-clock fields of an instant in America/New_York.
function etParts(at: Date) {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(at);
  const get = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0);
  let hour = get("hour");
  if (hour === 24) hour = 0; // some runtimes report midnight as "24"
  return { y: get("year"), mo: get("month"), d: get("day"), hour, minute: get("minute"), second: get("second") };
}

// ET offset (minutes) at an instant, e.g. -300 (EST) / -240 (EDT). Robust across
// runtimes: read the ET wall clock, treat it as UTC, diff from the real instant.
function etOffsetMinutes(at: Date): number {
  const e = etParts(at);
  const asIfUtc = Date.UTC(e.y, e.mo - 1, e.d, e.hour, e.minute, e.second);
  return Math.round((asIfUtc - at.getTime()) / 60000);
}

// Convert an ET wall-clock time to the corresponding UTC instant.
function etWallToUtc(y: number, mo: number, d: number, h: number, mi: number): Date {
  const asUtc = Date.UTC(y, mo - 1, d, h, mi, 0);
  const off = etOffsetMinutes(new Date(asUtc));
  return new Date(asUtc - off * 60000);
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const dateKey = ({ y, mo, d }: EtDate) => `${y}-${pad2(mo)}-${pad2(d)}`;

function isTradingDate(day: EtDate): boolean {
  const wd = new Date(Date.UTC(day.y, day.mo - 1, day.d)).getUTCDay(); // 0 Sun .. 6 Sat
  if (wd === 0 || wd === 6) return false;
  return !US_MARKET_HOLIDAYS.has(dateKey(day));
}

function addDays({ y, mo, d }: EtDate, n: number): EtDate {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  dt.setUTCDate(dt.getUTCDate() + n);
  return { y: dt.getUTCFullYear(), mo: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

// The New York date and minutes past midnight of an instant.
function etClock(now: Date): { today: EtDate; mins: number } {
  const e = etParts(now);
  return { today: { y: e.y, mo: e.mo, d: e.d }, mins: e.hour * 60 + e.minute };
}

/** The session the New York clock is in right now (see ExtendedMode). */
export function currentUsSession(now = new Date()): ExtendedMode | null {
  const { today, mins } = etClock(now);
  // A night session belongs to the trading day it runs into: 21:00 the
  // evening before until 04:00 on the day itself.
  if (mins < 4 * 60) return isTradingDate(today) ? "overnight" : "closed";
  if (mins >= 21 * 60) {
    return isTradingDate(addDays(today, 1)) ? "overnight" : "closed";
  }
  if (!isTradingDate(today)) return "closed";
  if (mins < 9 * 60 + 30) return "pre"; // 04:00–09:30 ET
  if (mins < 16 * 60) return null; // regular session
  if (mins < 20 * 60) return "post"; // 16:00–20:00 ET
  return "closed"; // 20:00–21:00 ET maintenance pause
}

/** True when the US stock market is in its regular trading session. */
export function isUsMarketOpen(now: Date = new Date()): boolean {
  return currentUsSession(now) === null;
}

/** True during US regular trading hours — isUsMarketOpen under the name the
 *  fold code uses (the two must stay one predicate: session null ⇔ open). */
export function currentUsRegularSession(now = new Date()): boolean {
  return isUsMarketOpen(now);
}

/** Why nothing trades while the clock says "closed". */
export type UsClosedReason = "pause" | "weekend" | "holiday";

/** The reason behind a "closed" clock; null while any session is on. */
export function usClosedReason(now = new Date()): UsClosedReason | null {
  if (currentUsSession(now) !== "closed") return null;
  const { today } = etClock(now);
  // On a non-trading day the day itself is the reason; on a trading day
  // (only closed from 20:00) it's whatever tomorrow is.
  const day = isTradingDate(today) ? addDays(today, 1) : today;
  if (isTradingDate(day)) return "pause";
  return US_MARKET_HOLIDAYS.has(dateKey(day)) ? "holiday" : "weekend";
}

/**
 * The most recent 20:00 ET at or before `now`. Prints newer than this
 * belong to the current (or just-ended) night session — the exchanges
 * trade from 21:00, off-exchange venues already from 20:00.
 */
export function lastUsEveningMs(now = new Date()): number {
  const { today } = etClock(now);
  const tonight = etWallToUtc(today.y, today.mo, today.d, 20, 0).getTime();
  if (tonight <= now.getTime()) return tonight;
  const y = addDays(today, -1);
  return etWallToUtc(y.y, y.mo, y.d, 20, 0).getTime();
}

/** The next night-session start (21:00 ET on the evening before a trading
 *  day) after `now`. */
export function nextUsNightSessionStart(now = new Date()): Date {
  const { today } = etClock(now);
  for (let i = 0; i < 14; i++) {
    const day = addDays(today, i);
    if (!isTradingDate(addDays(day, 1))) continue;
    const at = etWallToUtc(day.y, day.mo, day.d, 21, 0);
    if (at.getTime() > now.getTime()) return at;
  }
  // Unreachable in practice (14-day lookahead covers any holiday cluster).
  return etWallToUtc(today.y, today.mo, today.d, 21, 0);
}

/**
 * When the US market next changes state, and whether it is open right now.
 * If open → the next close (16:00 ET today). If closed → the next open
 * (09:30 ET on the next trading day, skipping weekends and holidays).
 */
export function nextUsMarketTransition(now: Date = new Date()): { open: boolean; at: Date } {
  const open = isUsMarketOpen(now);
  const { today } = etClock(now);

  if (open) {
    return { open, at: etWallToUtc(today.y, today.mo, today.d, 16, 0) };
  }

  for (let i = 0; i < 14; i++) {
    const day = addDays(today, i);
    if (!isTradingDate(day)) continue;
    const at = etWallToUtc(day.y, day.mo, day.d, 9, 30);
    if (at.getTime() > now.getTime()) return { open, at };
  }
  // Unreachable in practice (14-day lookahead covers any holiday cluster).
  return { open, at: etWallToUtc(today.y, today.mo, today.d, 9, 30) };
}

export type UsCountdown = {
  /** The session right now (null = regular hours). */
  session: ExtendedMode | null;
  /** What `at` is: the regular close (regular hours), the regular open
   *  (a pre/post/night session is trading), or the next night session's
   *  start (nothing trades). */
  target: "close" | "open" | "night";
  at: Date;
};

/** What the market-countdown chip counts down to right now. */
export function usCountdown(now = new Date()): UsCountdown {
  const session = currentUsSession(now);
  if (session === "closed") {
    return { session, target: "night", at: nextUsNightSessionStart(now) };
  }
  const t = nextUsMarketTransition(now);
  return { session, target: t.open ? "close" : "open", at: t.at };
}
