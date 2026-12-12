import { describe, expect, it } from "vitest";
import {
  bestQuotes,
  buyPrice,
  commissionFromPct,
  commissionToPct,
  parseCommissionPct,
  sellPrice,
} from "@/lib/priceMath";

describe("fund quotes", () => {
  it("applies one commission to both sides", () => {
    expect(buyPrice(20, 0.05)).toBeCloseTo(21, 10);
    expect(sellPrice(20, 0.05)).toBeCloseTo(19, 10);
  });

  it("falls back to the launch commission of 3%", () => {
    expect(buyPrice(100)).toBeCloseTo(103, 10);
    expect(sellPrice(100)).toBeCloseTo(97, 10);
  });

  it("quotes with the commission it is given", () => {
    const q = bestQuotes(20, null, null, true, 0.01);
    expect(q.ask).toBeCloseTo(20.2, 10);
    expect(q.bid).toBeCloseTo(19.8, 10);
  });

  it("prefers a better resting order on either side", () => {
    // A seller asks less than the fund; a buyer bids more than the buyback.
    const q = bestQuotes(20, 19.9, 20.3, true, 0.03);
    expect(q.ask).toBe(20.3);
    expect(q.bid).toBe(19.9);
  });

  it("has no ask while the fund is not selling and no one else is", () => {
    expect(bestQuotes(20, null, null, false, 0.03).ask).toBeNull();
    expect(bestQuotes(20, null, 21.5, false, 0.03).ask).toBe(21.5);
  });
});

describe("parseCommissionPct", () => {
  it("reads whole and decimal percentages, comma or dot", () => {
    expect(parseCommissionPct("3")).toEqual({ pct: 3 });
    expect(parseCommissionPct("2,5")).toEqual({ pct: 2.5 });
    expect(parseCommissionPct(" 2.75 % ")).toEqual({ pct: 2.75 });
    expect(parseCommissionPct("0")).toEqual({ pct: 0 });
    expect(parseCommissionPct("20")).toEqual({ pct: 20 });
  });

  it("rejects what is not a percentage", () => {
    for (const bad of ["", "abc", "-1", "3%%", "1,234", "2,5,1", "1e2", "0x10"]) {
      expect(parseCommissionPct(bad)).toHaveProperty("error");
    }
  });

  it("rejects a commission above the cap", () => {
    expect(parseCommissionPct("20,01")).toHaveProperty("error");
    expect(parseCommissionPct("300")).toHaveProperty("error");
  });
});

describe("percent ↔ stored fraction", () => {
  it("converts without float dust", () => {
    expect(commissionFromPct(3)).toBe(0.03);
    expect(commissionFromPct(2.5)).toBe(0.025);
    expect(commissionFromPct(0.07)).toBe(0.0007);
    expect(commissionToPct(0.03)).toBe(3);
    expect(commissionToPct(0.0275)).toBe(2.75);
    expect(commissionToPct(0.07)).toBe(7);
  });
});
