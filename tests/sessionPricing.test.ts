import { describe, expect, it } from "vitest";
import {
  batchMajorityState,
  effectiveSessionMode,
  nightPrintOf,
  sessionPriceOf,
  sessionPrintOf,
} from "@/lib/sessionPricing";
import { mkQuote } from "./fixtures";

const q = (marketState: string | null) => mkQuote({ symbol: "X", marketState });

// December: New York is UTC-5. Monday 2026-12-07's close, its after-market
// and the night session that runs into Tuesday 2026-12-08.
const ms = (iso: string) => Date.parse(iso);
const MON_CLOSE = ms("2026-12-07T21:00:00Z"); // Mon 16:00 EST
const MON_AFTER = ms("2026-12-08T00:59:00Z"); // Mon 19:59 EST
const MON_NIGHT = ms("2026-12-08T04:00:00Z"); // Mon 23:00 EST
const SUN_NIGHT = ms("2026-12-07T04:00:00Z"); // Sun 23:00 EST (previous night)
const TUE_PRE = ms("2026-12-08T10:00:00Z"); // Tue 05:00 EST
const nightNow = new Date("2026-12-08T07:00:00Z"); // Tue 02:00 EST
const preNow = new Date("2026-12-08T10:30:00Z"); // Tue 05:30 EST
const pauseNow = new Date("2026-12-08T01:30:00Z"); // Mon 20:30 EST

/** A quote as Yahoo shows it after Monday's close: regular close 100, the
 *  after-market closing at 102, optionally a night print. */
const monday = (over: Parameters<typeof mkQuote>[0] = { symbol: "X" }) =>
  mkQuote({
    marketState: "CLOSED",
    regularMarketPrice: 100,
    regularMarketTimeMs: MON_CLOSE,
    postMarketPrice: 102,
    postMarketTimeMs: MON_AFTER,
    ...over,
  });

describe("batchMajorityState", () => {
  it("finds the majority window", () => {
    expect(batchMajorityState([q("PRE"), q("PRE"), q("CLOSED")])).toBe("pre");
    expect(batchMajorityState([q("POST"), q("POST"), q("PRE")])).toBe("post");
  });
  it("returns null when no window reaches half the batch", () => {
    expect(batchMajorityState([q("CLOSED"), q("CLOSED")])).toBeNull();
    expect(
      batchMajorityState([q("PRE"), q("CLOSED"), q("CLOSED")]),
    ).toBeNull();
  });

  it("counts 'at least half', pre checked first — an even tie reads as pre", () => {
    // The wall-clock `expected` gate upstream means a tie can only ever
    // confirm the window the clock already claims; documenting the exact
    // threshold so a refactor can't silently tighten or loosen it.
    expect(batchMajorityState([q("PRE"), q("POST")])).toBe("pre");
  });
});

describe("nightPrintOf", () => {
  it("reads Yahoo's overnight fields from the running night session", () => {
    const quote = monday({ symbol: "X", overnightPrice: 103, overnightTimeMs: MON_NIGHT });
    expect(nightPrintOf(quote, nightNow)).toEqual({ price: 103, timeMs: MON_NIGHT });
  });

  it("ignores the previous night's print and the after-market close", () => {
    expect(
      nightPrintOf(
        monday({ symbol: "X", overnightPrice: 99, overnightTimeMs: SUN_NIGHT }),
        nightNow,
      ),
    ).toBeNull();
    expect(nightPrintOf(monday(), nightNow)).toBeNull();
  });

  it("takes an after-market field stamped after 20:00 as a night print", () => {
    const quote = monday({ symbol: "X", postMarketPrice: 104, postMarketTimeMs: MON_NIGHT });
    expect(nightPrintOf(quote, nightNow)).toEqual({ price: 104, timeMs: MON_NIGHT });
  });

  it("needs a print time — an unstamped price can't prove it's from tonight", () => {
    expect(
      nightPrintOf(monday({ symbol: "X", overnightPrice: 103 }), nightNow),
    ).toBeNull();
  });
});

describe("sessionPrintOf / sessionPriceOf", () => {
  it("reads the window's own field; closed holds the after-market close", () => {
    const quote = mkQuote({ symbol: "X", preMarketPrice: 101, postMarketPrice: 102 });
    expect(sessionPriceOf(quote, "pre")).toBe(101);
    expect(sessionPriceOf(quote, "post")).toBe(102);
    expect(sessionPriceOf(quote, "closed")).toBe(102);
  });

  it("night: tonight's print, else the after-market close the symbol stands at", () => {
    const traded = monday({ symbol: "X", overnightPrice: 103, overnightTimeMs: MON_NIGHT });
    expect(sessionPrintOf(traded, "overnight", nightNow)).toEqual({
      price: 103,
      timeMs: MON_NIGHT,
    });
    expect(sessionPriceOf(monday(), "overnight", nightNow)).toBe(102);
  });

  it("drops prints older than the regular close (Yahoo keeps stale fields)", () => {
    // After Tuesday's close Yahoo still carries Tuesday's pre-market…
    const stalePre = mkQuote({
      symbol: "X",
      regularMarketTimeMs: ms("2026-12-08T21:00:00Z"), // Tue 16:00 EST
      preMarketPrice: 101,
      preMarketTimeMs: TUE_PRE,
    });
    expect(sessionPrintOf(stalePre, "pre")).toBeNull();
    // …and in the first seconds after Monday's close, Friday's after-market.
    const stalePost = monday({
      symbol: "X",
      postMarketTimeMs: ms("2026-12-05T00:59:00Z"), // Fri 19:59 EST
    });
    expect(sessionPriceOf(stalePost, "post")).toBeNull();
    expect(sessionPriceOf(stalePost, "closed")).toBeNull();
  });

  it("rejects non-positive prices", () => {
    expect(sessionPriceOf(mkQuote({ symbol: "X", postMarketPrice: 0 }), "post")).toBeNull();
  });
});

describe("effectiveSessionMode", () => {
  // 2026-08-26 (Wed): 05:00 EDT = pre window, 17:00 EDT = post window.
  const summerPre = new Date("2026-08-26T09:00:00Z");
  const summerPost = new Date("2026-08-26T21:00:00Z");
  const regularNow = new Date("2026-08-26T15:00:00Z");
  const weekendNow = new Date("2026-08-29T15:00:00Z");

  it("confirms a live window when the batch agrees", () => {
    expect(effectiveSessionMode([q("PRE"), q("PRE")], summerPre)).toBe("pre");
    expect(effectiveSessionMode([q("POST"), q("POST")], summerPost)).toBe("post");
  });

  it("confirms the night session by tonight's prints", () => {
    const traded = monday({ symbol: "X", overnightPrice: 103, overnightTimeMs: MON_NIGHT });
    expect(effectiveSessionMode([traded, monday()], nightNow)).toBe("overnight");
    // Nobody has traded tonight (or Yahoo sends no night prints): the
    // after-market close simply holds.
    expect(effectiveSessionMode([monday(), monday()], nightNow)).toBe("closed");
  });

  it("rides the night that just ended in a pre window whose quotes haven't flipped", () => {
    // 04:00 ET boundary: the clock says pre, the tape hasn't moved on yet.
    const traded = monday({ symbol: "X", overnightPrice: 103, overnightTimeMs: MON_NIGHT });
    expect(effectiveSessionMode([traded], preNow)).toBe("overnight");
    expect(effectiveSessionMode([monday()], preNow)).toBe("closed");
  });

  it("yields null for a disagreeing post window and during regular hours", () => {
    expect(effectiveSessionMode([q("CLOSED")], summerPost)).toBeNull();
    expect(effectiveSessionMode([q("REGULAR")], regularNow)).toBeNull();
  });

  it("reads closed on weekends and in the 20:00 pause, whatever the quotes say", () => {
    expect(effectiveSessionMode([q("CLOSED")], weekendNow)).toBe("closed");
    expect(effectiveSessionMode([q("POST")], pauseNow)).toBe("closed");
  });
});
