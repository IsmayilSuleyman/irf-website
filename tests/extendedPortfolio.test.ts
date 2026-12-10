import { describe, expect, it } from "vitest";
import {
  computeExtendedPortfolio,
  historyModeFor,
  quietFold,
} from "@/lib/extendedPortfolio";
import { USD_TO_AZN } from "@/lib/sheets";
import { mkHolding, mkQuote } from "./fixtures";

// December: New York is UTC-5. Monday 2026-12-07's close and after-market,
// then the night session running into Tuesday.
const MON_CLOSE = Date.parse("2026-12-07T21:00:00Z"); // Mon 16:00 EST
const MON_AFTER = Date.parse("2026-12-08T00:59:00Z"); // Mon 19:59 EST
const MON_NIGHT = Date.parse("2026-12-08T04:00:00Z"); // Mon 23:00 EST
const nightNow = new Date("2026-12-08T07:00:00Z"); // Tue 02:00 EST
const preNow = new Date("2026-12-08T09:02:00Z"); // Tue 04:02 EST

describe("computeExtendedPortfolio", () => {
  it("measures the delta against the SHEET price, so sheet + delta ≡ shares × ext", () => {
    // Sheet says 100 while Yahoo's regular print is 104 (GOOGLEFINANCE lag)
    // — the delta must still make sheetValue + delta a real valuation.
    const holdings = [mkHolding({ symbol: "NVDA", priceUsd: 100, sharesHeld: 10 })];
    const quotes = [
      mkQuote({
        symbol: "NVDA",
        marketState: "POST",
        regularMarketPrice: 104,
        postMarketPrice: 105,
      }),
    ];
    const r = computeExtendedPortfolio(holdings, quotes, "post");
    expect(r).not.toBeNull();
    expect(r!.deltaAzn).toBeCloseTo(10 * (105 - 100) * USD_TO_AZN, 10);
    // sheetValue + delta = shares × extPrice, identically.
    const sheetValueAzn = 10 * 100 * USD_TO_AZN;
    expect(sheetValueAzn + r!.deltaAzn).toBeCloseTo(10 * 105 * USD_TO_AZN, 10);
    // The PERCENTAGES measure against Yahoo's settled regular print — the
    // sheet's catch-up lag must not step the badge % or the session
    // history while the extended price never moved.
    expect(r!.changePct).toBeCloseTo(105 / 104 - 1, 10);
    expect(r!.perSymbol.NVDA.changePct).toBeCloseTo(105 / 104 - 1, 10);
  });

  it("rejects a pre/post window whose quote majority disagrees (stale cache)", () => {
    const holdings = [mkHolding({ symbol: "NVDA", sharesHeld: 5 })];
    const quotes = [
      mkQuote({
        symbol: "NVDA",
        marketState: "POST",
        regularMarketPrice: 100,
        preMarketPrice: 101,
      }),
    ];
    expect(computeExtendedPortfolio(holdings, quotes, "pre")).toBeNull();
  });

  it("closed needs no state agreement — the after-market close persists", () => {
    const holdings = [mkHolding({ symbol: "NVDA", sharesHeld: 5 })];
    const quotes = [
      mkQuote({
        symbol: "NVDA",
        marketState: "CLOSED",
        regularMarketPrice: 100,
        postMarketPrice: 102,
        postMarketTimeMs: 1_700_000_000_000,
      }),
    ];
    const r = computeExtendedPortfolio(holdings, quotes, "closed");
    expect(r).not.toBeNull();
    expect(r!.mode).toBe("closed");
    expect(r!.deltaAzn).toBeCloseTo(5 * 2 * USD_TO_AZN, 10);
    expect(r!.asOfMs).toBe(1_700_000_000_000);
  });

  it("carries uncovered positions at their sheet price (dilution, coveredCount)", () => {
    const holdings = [
      mkHolding({ symbol: "AAA", priceUsd: 100, sharesHeld: 1 }),
      mkHolding({ symbol: "BBB", priceUsd: 100, sharesHeld: 1 }),
    ];
    const quotes = [
      mkQuote({
        symbol: "AAA",
        marketState: "CLOSED",
        postMarketPrice: 110,
      }),
      mkQuote({ symbol: "BBB", marketState: "CLOSED" }),
    ];
    const r = computeExtendedPortfolio(holdings, quotes, "closed");
    expect(r).not.toBeNull();
    expect(r!.coveredCount).toBe(1);
    expect(r!.totalCount).toBe(2);
    // +10% on half the base dilutes to +5% overall.
    expect(r!.changePct).toBeCloseTo(0.05, 10);
    expect(Object.keys(r!.perSymbol)).toEqual(["AAA"]);
  });

  it("returns null when no position has an extended print", () => {
    const holdings = [mkHolding({ symbol: "AAA", sharesHeld: 1 })];
    const quotes = [mkQuote({ symbol: "AAA", marketState: "CLOSED" })];
    expect(computeExtendedPortfolio(holdings, quotes, "closed")).toBeNull();
  });

  it("skips cash and zero-share rows entirely", () => {
    const holdings = [
      mkHolding({ symbol: "CASH", isCash: true, sharesHeld: 100 }),
      mkHolding({ symbol: "AAA", sharesHeld: 0 }),
      mkHolding({ symbol: "BBB", priceUsd: 50, sharesHeld: 2 }),
    ];
    const quotes = [
      mkQuote({ symbol: "BBB", marketState: "CLOSED", postMarketPrice: 51 }),
    ];
    const r = computeExtendedPortfolio(holdings, quotes, "closed");
    expect(r).not.toBeNull();
    expect(r!.totalCount).toBe(1);
    expect(r!.deltaAzn).toBeCloseTo(2 * 1 * USD_TO_AZN, 10);
  });
});

describe("computeExtendedPortfolio — the night session", () => {
  const holdings = [
    mkHolding({ symbol: "AAA", priceUsd: 100, sharesHeld: 1 }),
    mkHolding({ symbol: "BBB", priceUsd: 100, sharesHeld: 1 }),
  ];
  const afterMarket = (symbol: string, post: number) =>
    mkQuote({
      symbol,
      marketState: "CLOSED",
      regularMarketPrice: 100,
      regularMarketTimeMs: MON_CLOSE,
      postMarketPrice: post,
      postMarketTimeMs: MON_AFTER,
    });

  it("prices traded positions at tonight's print and quiet ones at their after-market close", () => {
    const quotes = [
      { ...afterMarket("AAA", 102), overnightPrice: 106, overnightTimeMs: MON_NIGHT },
      afterMarket("BBB", 98),
    ];
    const r = computeExtendedPortfolio(holdings, quotes, "overnight", nightNow);
    expect(r).not.toBeNull();
    expect(r!.mode).toBe("overnight");
    // Only AAA traded tonight; BBB still counts at its 98 close.
    expect(r!.coveredCount).toBe(1);
    expect(r!.asOfMs).toBe(MON_NIGHT);
    expect(r!.perSymbol.AAA.priceUsd).toBe(106);
    expect(r!.perSymbol.BBB.priceUsd).toBe(98);
    expect(r!.deltaAzn).toBeCloseTo((6 - 2) * USD_TO_AZN, 10);
    expect(r!.changePct).toBeCloseTo((106 + 98) / 200 - 1, 10);
  });

  it("is null until something in the book trades tonight", () => {
    const quotes = [afterMarket("AAA", 102), afterMarket("BBB", 98)];
    expect(computeExtendedPortfolio(holdings, quotes, "overnight", nightNow)).toBeNull();
  });

  it("folds Yahoo's untimed full-day prices — with no quote time to show", () => {
    // AAA's full-day move from Friday's 99 close says it last traded at 104.
    const quotes = [
      {
        ...afterMarket("AAA", 102),
        regularMarketPreviousClose: 99,
        fulldayChange: 5,
        fulldayChangePercent: (5 / 99) * 100,
      },
      afterMarket("BBB", 98),
    ];
    const r = computeExtendedPortfolio(holdings, quotes, "overnight", nightNow);
    expect(r).not.toBeNull();
    expect(r!.mode).toBe("overnight");
    expect(r!.coveredCount).toBe(1);
    expect(r!.asOfMs).toBeNull();
    expect(r!.perSymbol.AAA.priceUsd).toBeCloseTo(104, 10);
    expect(r!.perSymbol.BBB.priceUsd).toBe(98);
  });
});

describe("quietFold", () => {
  const holdings = [mkHolding({ symbol: "AAA", priceUsd: 100, sharesHeld: 1 })];
  const quiet = mkQuote({
    symbol: "AAA",
    marketState: "CLOSED",
    regularMarketPrice: 100,
    regularMarketTimeMs: MON_CLOSE,
    postMarketPrice: 102,
    postMarketTimeMs: MON_AFTER,
  });
  const traded = { ...quiet, overnightPrice: 105, overnightTimeMs: MON_NIGHT };

  it("lets a pre window that hasn't flipped ride the night that just ended", () => {
    expect(quietFold(holdings, [traded], "pre", preNow)?.mode).toBe("overnight");
    expect(quietFold(holdings, [quiet], "pre", preNow)?.mode).toBe("closed");
  });

  it("holds the after-market close for a quiet night or post window", () => {
    const night = quietFold(holdings, [quiet], "overnight", nightNow);
    expect(night?.mode).toBe("closed");
    expect(night?.perSymbol.AAA.priceUsd).toBe(102);
    expect(quietFold(holdings, [quiet], "post", nightNow)?.mode).toBe("closed");
  });

  it("has nothing quieter than closed", () => {
    expect(quietFold(holdings, [quiet], "closed", nightNow)).toBeNull();
  });
});

describe("historyModeFor", () => {
  it("charts each live session's own points; closed shows the last after-market", () => {
    expect(historyModeFor("pre")).toBe("pre");
    expect(historyModeFor("post")).toBe("post");
    expect(historyModeFor("overnight")).toBe("overnight");
    expect(historyModeFor("closed")).toBe("post");
  });
});
