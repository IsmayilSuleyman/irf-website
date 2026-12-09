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
// guard absorbs the early close.
//
// Full-day holidays are COMPUTED from the exchanges' standing rules (NYSE
// Rule 7.2), so there is no list to extend each year:
//   New Year's Day          1 January
//   Martin Luther King Jr.  third Monday of January
//   Washington's Birthday   third Monday of February
//   Good Friday             two days before Easter Sunday
//   Memorial Day            last Monday of May
//   Juneteenth              19 June (an exchange holiday since 2022)
//   Independence Day        4 July
//   Labor Day               first Monday of September
//   Thanksgiving            fourth Thursday of November
//   Christmas               25 December
// A fixed-date holiday that lands on a Sunday is observed the Monday
// after; on a Saturday, the Friday before — except New Year's Day: that
// Friday is 31 December, the year-end close, which the exchanges keep.
// One-off closures (a national day of mourning, a storm) cannot be
// computed; like the early closes, the quotes' marketState guard absorbs
// them. A holiday the exchanges ADD one day needs a line in
// buildUsMarketHolidays.

type EtDate = { y: number; mo: number; d: number };

const pad2 = (n: number) => String(n).padStart(2, "0");
const dateKey = ({ y, mo, d }: EtDate) => `${y}-${pad2(mo)}-${pad2(d)}`;

function addDays({ y, mo, d }: EtDate, n: number): EtDate {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  dt.setUTCDate(dt.getUTCDate() + n);
  return { y: dt.getUTCFullYear(), mo: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

// 0 Sun .. 6 Sat.
const weekdayOf = ({ y, mo, d }: EtDate) =>
  new Date(Date.UTC(y, mo - 1, d)).getUTCDay();

// The nth `weekday` of a month (n = 1 is the first).
function nthWeekday(y: number, mo: number, weekday: number, n: number): EtDate {
  const first = weekdayOf({ y, mo, d: 1 });
  return { y, mo, d: 1 + ((weekday - first + 7) % 7) + (n - 1) * 7 };
}

// The last `weekday` of a month.
function lastWeekday(y: number, mo: number, weekday: number): EtDate {
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate(); // day 0 of next month
  const back = (weekdayOf({ y, mo, d: last }) - weekday + 7) % 7;
  return { y, mo, d: last - back };
}

// Easter Sunday in the Gregorian calendar (the "anonymous Gregorian"
// computus of Meeus/Jones/Butcher) — exact for every year, no tables.
function easterSunday(y: number): EtDate {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return { y, mo: Math.floor(n / 31), d: (n % 31) + 1 };
}

// The weekday a fixed-date holiday closes the market on; null when a
// Saturday holiday is simply not observed (New Year's Day).
function observed(day: EtDate, fridayBefore = true): EtDate | null {
  const wd = weekdayOf(day);
  if (wd === 0) return addDays(day, 1);
  if (wd === 6) return fridayBefore ? addDays(day, -1) : null;
  return day;
}

function buildUsMarketHolidays(y: number): Set<string> {
  const days: (EtDate | null)[] = [
    observed({ y, mo: 1, d: 1 }, false), // New Year's Day
    nthWeekday(y, 1, 1, 3), // Martin Luther King Jr. Day
    nthWeekday(y, 2, 1, 3), // Washington's Birthday
    addDays(easterSunday(y), -2), // Good Friday
    lastWeekday(y, 5, 1), // Memorial Day
    y >= 2022 ? observed({ y, mo: 6, d: 19 }) : null, // Juneteenth
    observed({ y, mo: 7, d: 4 }), // Independence Day
    nthWeekday(y, 9, 1, 1), // Labor Day
    nthWeekday(y, 11, 4, 4), // Thanksgiving
    observed({ y, mo: 12, d: 25 }), // Christmas
  ];
  const keys = new Set<string>();
  for (const day of days) if (day) keys.add(dateKey(day));
  return keys;
}

const holidaysByYear = new Map<number, Set<string>>();

/** The "YYYY-MM-DD" keys of a year's full-day US market holidays. */
export function usMarketHolidays(year: number): ReadonlySet<string> {
  let keys = holidaysByYear.get(year);
  if (!keys) {
    keys = buildUsMarketHolidays(year);
    holidaysByYear.set(year, keys);
  }
  return keys;
}

// No observance ever crosses into another year (a Saturday New Year's
// Day is the only candidate, and it is not observed), so a date's own
// year decides.
const isUsMarketHoliday = (day: EtDate) =>
  usMarketHolidays(day.y).has(dateKey(day));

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

function isTradingDate(day: EtDate): boolean {
  const wd = weekdayOf(day);
  if (wd === 0 || wd === 6) return false;
  return !isUsMarketHoliday(day);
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
  return isUsMarketHoliday(day) ? "holiday" : "weekend";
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
