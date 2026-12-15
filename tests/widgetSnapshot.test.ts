import { describe, expect, it } from "vitest";
import type { TickerQuote } from "@/lib/marketTicker";
import type { NavPoint } from "@/lib/priceHistory";
import { buildWidgetSnapshot, WIDGET_CLOSES } from "@/lib/widgetSnapshot";

const quote = (key: string, price: number, changePct: number | null): TickerQuote => ({
  key,
  label: key,
  price,
  changePct,
  spark: [1, 2, 3],
});

const ticker: TickerQuote[] = [
  quote("sp500", 6912.456, 0.00213),
  quote("nasdaq", 25100, 0.004),
  quote("btc", 104250.333, -0.01234),
  quote("gold", 4321.8, 0.0041),
  quote("silver", 58.4199, null),
  quote("oil", 70.1, 0.01),
];

// Weekend rows repeat Friday's close, as the cron writes them.
const history: NavPoint[] = [
  { label: "p", price: 25.28, recordedAt: "2026-08-24" },
  { label: "p", price: 25.65, recordedAt: "2026-08-22" },
  { label: "p", price: 25.64, recordedAt: "2026-08-23" },
  { label: "p", price: 24.82, recordedAt: "2026-08-25" },
];

const base = {
  unitPrice: 25,
  totalUnits: 10_000,
  deltaAzn: 1_500,
  history,
  ticker,
  now: 1_800_000_000_000,
};

describe("buildWidgetSnapshot", () => {
  it("moves the Sheet price by the live delta and measures it from the newest close", () => {
    const s = buildWidgetSnapshot(base);
    expect(s.irf?.price).toBe(25.15);
    expect(s.irf?.prevClose).toBe(24.82);
    expect(s.irf?.changePct).toBeCloseTo(25.15 / 24.82 - 1, 5);
    expect(s.irf?.closes).toEqual([25.65, 25.64, 25.28, 24.82]);
    expect(s.t).toBe(base.now);
  });

  it("keeps the Sheet price when there is no live delta or no unit count", () => {
    expect(buildWidgetSnapshot({ ...base, deltaAzn: null }).irf?.price).toBe(25);
    expect(buildWidgetSnapshot({ ...base, totalUnits: 0 }).irf?.price).toBe(25);
  });

  it("has no change before the first recorded close", () => {
    const s = buildWidgetSnapshot({ ...base, history: [] });
    expect(s.irf?.prevClose).toBeNull();
    expect(s.irf?.changePct).toBeNull();
    expect(s.irf?.closes).toEqual([]);
  });

  it("sends only the last closes", () => {
    const long: NavPoint[] = Array.from({ length: WIDGET_CLOSES + 12 }, (_, i) => ({
      label: "p",
      price: 20 + i / 100,
      recordedAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
    }));
    const closes = buildWidgetSnapshot({ ...base, history: long }).irf?.closes ?? [];
    expect(closes).toHaveLength(WIDGET_CLOSES);
    expect(closes[closes.length - 1]).toBe(20.41);
  });

  it("drops the fund part when the Sheet has no price", () => {
    expect(buildWidgetSnapshot({ ...base, unitPrice: null }).irf).toBeNull();
    expect(buildWidgetSnapshot({ ...base, unitPrice: 0 }).irf).toBeNull();
  });

  it("lists gold, Bitcoin, the S&P 500 and silver in the widget's order", () => {
    const s = buildWidgetSnapshot(base);
    expect(s.markets).toEqual([
      { key: "gold", price: 4321.8, changePct: 0.0041 },
      { key: "btc", price: 104250.33, changePct: -0.01234 },
      { key: "sp500", price: 6912.46, changePct: 0.00213 },
      { key: "silver", price: 58.42, changePct: null },
    ]);
    const some = buildWidgetSnapshot({ ...base, ticker: ticker.filter((q) => q.key !== "btc") });
    expect(some.markets.map((m) => m.key)).toEqual(["gold", "sp500", "silver"]);
  });

  // The route is public: this pins every key it can send, so a holder,
  // a unit count or a fund total can't slip in unnoticed.
  it("carries fund-wide figures and public quotes only", () => {
    const s = buildWidgetSnapshot(base);
    expect(Object.keys(s).sort()).toEqual(["irf", "markets", "t"]);
    expect(Object.keys(s.irf ?? {}).sort()).toEqual([
      "changePct",
      "closes",
      "prevClose",
      "price",
    ]);
    for (const m of s.markets) {
      expect(Object.keys(m).sort()).toEqual(["changePct", "key", "price"]);
    }
  });
});
