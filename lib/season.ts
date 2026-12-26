// The New Year season, worked out from the date alone, so it comes and goes
// every winter without anyone switching it on. All dates are Baku days: the
// country has no daylight saving, so its clock is always UTC+4.

const BAKU_OFFSET_MS = 4 * 3_600_000;

/** First day of the season (Baku). */
const STARTS = { month: 12, day: 15 };
/** Last day of the season (Baku), shown until its midnight. */
const ENDS = { month: 1, day: 10 };
/** How long after midnight the greeting still plays by itself. */
const GREETING_DAYS = 3;

export type Season = {
  /** The year being welcomed: 2027 from December 2026 to January 2027. */
  year: number;
  /** 1 January 00:00 in Baku, as epoch milliseconds. */
  newYearMs: number;
  /** Counting down to midnight, or already in the new year. */
  phase: "before" | "after";
  /** The first days after midnight: greet whoever has not seen it yet. */
  greeting: boolean;
};

/** Midnight in Baku at the start of a calendar day. */
function bakuMidnight(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day) - BAKU_OFFSET_MS;
}

/** The season `nowMs` falls in, or null for the rest of the year. */
export function seasonAt(nowMs: number): Season | null {
  const baku = new Date(nowMs + BAKU_OFFSET_MS);
  const year =
    baku.getUTCFullYear() + (baku.getUTCMonth() + 1 >= STARTS.month ? 1 : 0);

  const from = bakuMidnight(year - 1, STARTS.month, STARTS.day);
  const until = bakuMidnight(year, ENDS.month, ENDS.day + 1);
  if (nowMs < from || nowMs >= until) return null;

  const newYearMs = bakuMidnight(year, 1, 1);
  return {
    year,
    newYearMs,
    phase: nowMs < newYearMs ? "before" : "after",
    greeting:
      nowMs >= newYearMs && nowMs < newYearMs + GREETING_DAYS * 86_400_000,
  };
}

/** The time left, split for the counter. Rounded up, so it reads 00:00:01
 *  through the last second and reaches zero exactly at midnight. */
export function countdownParts(msLeft: number): {
  days: number;
  clock: string;
} {
  const total = Math.max(0, Math.ceil(msLeft / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    days: Math.floor(total / 86_400),
    clock: [
      pad(Math.floor((total % 86_400) / 3600)),
      pad(Math.floor((total % 3600) / 60)),
      pad(total % 60),
    ].join(":"),
  };
}
