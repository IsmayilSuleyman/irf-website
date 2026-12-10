import { describe, expect, it } from "vitest";
import {
  anchorCloseBefore,
  bakuDateIso,
  goldLiveInitOf,
  goldLiveQuoteOf,
  goldPollMs,
  liveOfferAzn,
} from "@/lib/goldLive";
import type { ExtendedQuote } from "@/lib/yahoo";

// December: New York is UTC-5, Baku UTC+4.
const at = (iso: string) => new Date(iso);
const REGULAR = at("2026-12-01T15:00:00Z"); // Tue 10:00 ET
const PRE = at("2026-12-01T10:00:00Z"); // Tue 05:00 ET
const OVERNIGHT = at("2026-12-02T03:00:00Z"); // Tue 22:00 ET (night session)
const PAUSE = at("2026-12-02T01:30:00Z"); // Tue 20:30 ET (20:00–21:00 pause)
const SATURDAY = at("2026-12-05T15:00:00Z");

const quote = (over: Partial<ExtendedQuote>): ExtendedQuote => ({
  symbol: "GLDM",
  marketState: "REGULAR",
  regularMarketPrice: 71,
  regularMarketPreviousClose: 70,
  regularMarketTimeMs: null,
  preMarketPrice: null,
  preMarketChangePercent: null,
  postMarketPrice: null,
  postMarketChangePercent: null,
  preMarketTimeMs: null,
  postMarketTimeMs: null,
  overnightPrice: null,
  overnightChangePercent: null,
  overnightTimeMs: null,
  fulldayChange: null,
  fulldayChangePercent: null,
  ...over,
});

const CLOSES = [
  { t: "2026-11-25", close: 69.5 },
  { t: "2026-11-27", close: 70.1 }, // Fri (Thu was Thanksgiving)
  { t: "2026-11-30", close: 70.4 }, // Mon
  { t: "2026-12-01", close: 71.2 }, // Tue — partial until 16:00 ET
];

describe("goldLiveQuoteOf", () => {
  it("reads the regular price during the session", () => {
    expect(goldLiveQuoteOf(quote({}), REGULAR)).toEqual({
      priceUsd: 71,
      mode: null,
    });
  });
  it("reads the pre-market print before the open", () => {
    const q = quote({ marketState: "PRE", preMarketPrice: 71.4 });
    expect(goldLiveQuoteOf(q, PRE)).toEqual({ priceUsd: 71.4, mode: "pre" });
  });
  it("reads tonight's print in the night session", () => {
    const q = quote({
      marketState: "POSTPOST",
      postMarketPrice: 70.9,
      overnightPrice: 71.1,
      overnightTimeMs: Date.parse("2026-12-02T02:30:00Z"), // Tue 21:30 ET
    });
    expect(goldLiveQuoteOf(q, OVERNIGHT)).toEqual({
      priceUsd: 71.1,
      mode: "overnight",
    });
  });
  it("reads tonight's price from Yahoo's full-day move (what Yahoo actually sends)", () => {
    const q = quote({
      marketState: "PREPRE",
      regularMarketTimeMs: Date.parse("2026-12-01T21:00:00Z"), // Tue 16:00 ET
      postMarketPrice: 70.9,
      postMarketTimeMs: Date.parse("2026-12-02T00:59:00Z"), // Tue 19:59 ET
      // Tonight's last trade 70.6, measured from Monday's 70 close.
      fulldayChange: 0.6,
      fulldayChangePercent: (0.6 / 70) * 100,
    });
    const live = goldLiveQuoteOf(q, OVERNIGHT);
    expect(live?.mode).toBe("overnight");
    expect(live?.priceUsd).toBeCloseTo(70.6, 10);
  });
  it("holds the after-market close until GLDM trades tonight, and while closed", () => {
    const q = quote({ marketState: "POSTPOST", postMarketPrice: 70.9 });
    expect(goldLiveQuoteOf(q, OVERNIGHT)).toEqual({ priceUsd: 70.9, mode: "closed" });
    expect(goldLiveQuoteOf(q, PAUSE)).toEqual({ priceUsd: 70.9, mode: "closed" });
    expect(goldLiveQuoteOf(q, SATURDAY)).toEqual({ priceUsd: 70.9, mode: "closed" });
  });
  it("falls back to the regular price when the window has no print", () => {
    expect(goldLiveQuoteOf(quote({ marketState: "PRE" }), PRE)).toEqual({
      priceUsd: 71,
      mode: null,
    });
    expect(goldLiveQuoteOf(null, REGULAR)).toBeNull();
  });
});

describe("anchorCloseBefore", () => {
  it("matches a table to the previous session's close", () => {
    expect(anchorCloseBefore(CLOSES, "2026-12-01", REGULAR)).toBe(70.4);
  });
  it("matches a Monday table to Friday", () => {
    expect(anchorCloseBefore(CLOSES, "2026-11-30", REGULAR)).toBe(70.1);
  });
  it("skips a New York session that hasn't closed yet", () => {
    // Baku 00:30 Wed = 15:30 ET Tue: Wednesday's table, Tuesday still trading.
    expect(
      anchorCloseBefore(CLOSES, "2026-12-02", at("2026-12-01T20:30:00Z")),
    ).toBe(70.4);
    // 16:30 ET: Tuesday's close is final.
    expect(
      anchorCloseBefore(CLOSES, "2026-12-02", at("2026-12-01T21:30:00Z")),
    ).toBe(71.2);
  });
  it("has no anchor without an earlier close", () => {
    expect(anchorCloseBefore(CLOSES, "2026-11-20", REGULAR)).toBeNull();
    expect(anchorCloseBefore([], "2026-12-01", REGULAR)).toBeNull();
  });
});

describe("liveOfferAzn", () => {
  it("moves our offer by GLDM's move since the anchor", () => {
    expect(liveOfferAzn(211.5, 71.808, 70.4)).toBe(215.73); // +2%
    expect(liveOfferAzn(211.5, 69.344, 70.4)).toBe(208.33); // −1,5%
    expect(liveOfferAzn(211.5, 70.4, 70.4)).toBe(211.5);
  });
  it("stays at AzerGold's midpoint without a live read", () => {
    expect(liveOfferAzn(211.5, null, 70.4)).toBe(211.5);
    expect(liveOfferAzn(211.5, 71, null)).toBe(211.5);
  });
});

describe("goldLiveInitOf", () => {
  it("bundles the anchor with the render-time price", () => {
    expect(
      goldLiveInitOf(CLOSES, { priceUsd: 71, mode: null }, "2026-12-01", REGULAR),
    ).toEqual({ anchorUsd: 70.4, priceUsd: 71, mode: null });
  });
  it("falls back to Baku's date when AzerGold's table had none", () => {
    expect(bakuDateIso(at("2026-12-01T21:00:00Z"))).toBe("2026-12-02");
    expect(goldLiveInitOf(CLOSES, null, null, at("2026-12-01T21:30:00Z"))).toEqual(
      { anchorUsd: 71.2, priceUsd: null, mode: null },
    );
  });
  it("is static when the closes can't be read", () => {
    expect(goldLiveInitOf(null, { priceUsd: 71, mode: null }, "2026-12-01")).toBeNull();
  });
});

describe("goldPollMs", () => {
  it("ticks every second while GLDM can trade, slowly when it can't", () => {
    expect(goldPollMs(REGULAR)).toBe(1_000);
    expect(goldPollMs(PRE)).toBe(1_000);
    expect(goldPollMs(OVERNIGHT)).toBe(1_000);
    expect(goldPollMs(PAUSE)).toBe(30_000);
    expect(goldPollMs(SATURDAY)).toBe(30_000);
  });
});
