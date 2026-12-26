import { describe, expect, it } from "vitest";
import { computePolicyReport, sleeveOf } from "@/lib/investmentPolicy";
import { buildMomentumItems } from "@/lib/momentumData";
import { withFundBonds } from "@/lib/sheets";
import { isTickerSymbol } from "@/lib/yahoo";
import { mkHolding } from "./fixtures";
import {
  fundBondBook,
  fundBondPosition,
  fundBondRow,
  isBondRowSymbol,
  isBondSector,
  parseFundBondRows,
  purchaseYield,
  type FundBondTerms,
} from "@/lib/fundBonds";

const base: FundBondTerms = {
  units: 20,
  nominalAzn: 100,
  couponRate: 0.07,
  couponEveryMonths: 6,
  buyPrice: 1,
  buyDate: "2027-02-02",
  boughtInterestAzn: 0,
  maturityDate: "2030-02-02",
  price: 1,
  priceDate: "2027-02-02",
  lastCouponPaid: null,
};
const lot = (name: string, over: Partial<FundBondTerms>, today: string) => {
  const terms = { ...base, ...over };
  return { name, terms, position: fundBondPosition(terms, today) };
};

describe("fundBondPosition", () => {
  it("earns 30/360 interest from the last paid coupon", () => {
    const p = fundBondPosition(base, "2027-04-02");
    expect(p.accruedAzn).toBeCloseTo((2000 * 0.07 * 60) / 360, 8);
    expect(p.valueAzn).toBeCloseTo(2000 + p.accruedAzn, 8);
    expect(p.nextCoupon).toEqual({
      date: "2027-08-02",
      amountAzn: 70,
      due: false,
    });
  });

  it("does not jump when a coupon falls due, only when it is recorded", () => {
    const before = fundBondPosition(base, "2027-08-02");
    expect(before.accruedAzn).toBeCloseTo(70, 8);
    const after = fundBondPosition(
      { ...base, lastCouponPaid: "2027-08-02" },
      "2027-08-02",
    );
    expect(before.valueAzn - after.valueAzn).toBeCloseTo(70, 8);
    expect(after.nextCoupon?.date).toBe("2028-02-02");
  });

  it("stops earning at maturity", () => {
    const paid = { ...base, lastCouponPaid: "2029-08-02" };
    const p = fundBondPosition(paid, "2030-06-01");
    expect(p.accruedAzn).toBeCloseTo(70, 8);
    expect(p.dailyAzn).toBe(0);
    expect(p.daysToMaturity).toBe(0);
  });
});

describe("purchaseYield", () => {
  it("equals the coupon when bought at nominal", () => {
    expect(purchaseYield(base)).toBeCloseTo(0.07, 8);
  });

  it("solves back to the price that was paid", () => {
    const y = purchaseYield({ ...base, buyPrice: 0.9934 })!;
    let pv = 1 / (1 + y / 2) ** 6;
    for (let k = 1; k <= 6; k++) pv += 0.035 / (1 + y / 2) ** k;
    expect(pv).toBeCloseTo(0.9934, 8);
    expect(y).toBeGreaterThan(0.07);
  });

  it("is below the coupon when bought above nominal", () => {
    expect(purchaseYield({ ...base, buyPrice: 1.02 })!).toBeLessThan(0.07);
  });
});

describe("fundBondBook", () => {
  const today = "2027-04-02";
  const book = fundBondBook([
    lot("B", {}, today),
    lot("A", { units: 10, couponRate: 0.1, maturityDate: "2028-02-02" }, today),
    lot("C", { units: 5, maturityDate: "2030-08-02" }, today),
  ]);

  it("orders by maturity and adds up the same year", () => {
    expect(book.lots.map((l) => l.name)).toEqual(["A", "B", "C"]);
    expect(book.maturities).toEqual([
      { year: 2028, amountAzn: 1000 },
      { year: 2030, amountAzn: 2500 },
    ]);
  });

  it("weights the average yield by cost", () => {
    expect(book.avgYield).toBeCloseTo((0.1 * 1000 + 0.07 * 2500) / 3500, 8);
  });

  it("adds coupons that fall on the same day", () => {
    expect(book.nextCoupon?.date).toBe("2027-08-02");
    expect(book.nextCoupon?.amountAzn).toBeCloseTo(50 + 70 + 17.5, 8);
    expect(book.nextCoupon?.names).toHaveLength(3);
  });
});

describe("coupons already received", () => {
  it("stay in the result after they have moved to cash", () => {
    const day = "2027-08-02";
    const before = fundBondPosition(base, day);
    const after = fundBondPosition({ ...base, lastCouponPaid: day }, day);
    expect(after.receivedAzn).toBeCloseTo(70, 8);
    expect(after.pnlAzn).toBeCloseTo(before.pnlAzn, 8);
    expect(before.nextCoupon?.due).toBe(true);
  });
});

describe("buying between two coupons", () => {
  // Bought 60 days after a coupon date: 23,33 ₼ of interest paid on top.
  const bought = (2000 * 0.07 * 60) / 360;
  const terms = { ...base, buyDate: "2027-04-02", boughtInterestAzn: bought };

  it("shows no gain or loss on the day of purchase", () => {
    const p = fundBondPosition(terms, "2027-04-02");
    expect(p.costAzn).toBeCloseTo(2000 + bought, 8);
    expect(p.pnlAzn).toBeCloseTo(0, 8);
  });

  it("gets the whole first coupon, not just its own days", () => {
    const p = fundBondPosition(terms, "2027-05-02");
    expect(p.nextCoupon?.date).toBe("2027-08-02");
    expect(p.nextCoupon?.amountAzn).toBeCloseTo(70, 8);
  });
});

describe("a note without a coupon", () => {
  const note = {
    ...base,
    couponRate: 0,
    couponEveryMonths: 0,
    buyPrice: 0.98,
    price: 0.98,
    maturityDate: "2027-08-02",
  };
  it("climbs evenly from the price paid to its nominal", () => {
    expect(fundBondPosition(note, "2027-02-02").valueAzn).toBeCloseTo(1960, 8);
    expect(fundBondPosition(note, "2027-05-02").valueAzn).toBeCloseTo(1980, 8);
    const end = fundBondPosition(note, "2027-09-01");
    expect(end.valueAzn).toBeCloseTo(2000, 8);
    expect(end.pnlAzn).toBeCloseTo(40, 8);
    expect(end.nextCoupon).toBeNull();
  });
  it("has a yield although it pays no coupon", () => {
    expect(purchaseYield(note)!).toBeCloseTo((1 / 0.98) ** 2 - 1, 6);
  });
});

// The tab's column-N formula, term by term. DAYS360(a, b, TRUE) is the
// European count: day 31 reads as 30 on both sides.
const DAYS360 = (a: string, b: string) => {
  const [y1, m1, d1] = a.split("-").map(Number);
  const [y2, m2, d2] = b.split("-").map(Number);
  return (
    (y2 - y1) * 360 + (m2 - m1) * 30 + Math.min(d2, 30) - Math.min(d1, 30)
  );
};
const sheetValue = (b: FundBondTerms, today: string) => {
  const t = today < b.maturityDate ? today : b.maturityDate;
  const f = b.units * b.nominalAzn;
  if (b.couponRate === 0) {
    const all = DAYS360(b.priceDate, b.maturityDate);
    const part = all ? DAYS360(b.priceDate, t) / all : 1;
    return f * (b.price + (1 - b.price) * part);
  }
  return (
    f * b.price +
    (b.lastCouponPaid ? 0 : b.boughtInterestAzn) +
    (f * b.couponRate * DAYS360(b.lastCouponPaid ?? b.buyDate, t)) / 360
  );
};

it("values a bond exactly like the sheet formula, on every day", () => {
  const cases: FundBondTerms[] = [
    base,
    { ...base, boughtInterestAzn: 12.5, price: 0.981 },
    { ...base, lastCouponPaid: "2027-08-02" },
    { ...base, couponRate: 0, couponEveryMonths: 0, price: 0.95 },
    { ...base, buyDate: "2027-01-31", maturityDate: "2028-08-31" },
  ];
  for (const b of cases) {
    const start = Date.parse(b.lastCouponPaid ?? b.buyDate);
    for (let d = 0; d < 1300; d++) {
      const day = new Date(start + d * 86_400_000).toISOString().slice(0, 10);
      expect(fundBondPosition(b, day).valueAzn).toBeCloseTo(
        sheetValue(b, day),
        6,
      );
    }
  }
});

describe("parseFundBondRows", () => {
  const row = ["Nümunə 2030", "AZ00", 20, 100, 0.07, 6, "02.02.2027", 0.9934, "", "2030-02-02"];

  it("falls back to the purchase price until a newer one is typed", () => {
    const { lots, skipped } = parseFundBondRows([row, [], [""]], "2027-04-02");
    expect(skipped).toEqual([]);
    expect(lots).toHaveLength(1);
    expect(lots[0].terms).toMatchObject({
      buyDate: "2027-02-02",
      price: 0.9934,
      priceDate: "2027-02-02",
      boughtInterestAzn: 0,
      lastCouponPaid: null,
    });
  });

  it("reports rows it cannot trust instead of repairing them", () => {
    const change = (i: number, v: unknown) =>
      row.map((c, j) => (j === 0 ? `sütun ${i}` : j === i ? v : c));
    const { lots, skipped } = parseFundBondRows(
      [
        change(2, ""), // no units
        change(4, 7), // 7 instead of 7%
        change(5, ""), // coupon without a rhythm
        change(7, 99.34), // price without the percent sign
        change(7, "99,34%"), // text
        change(9, "2026-02-02"), // matures before the purchase
      ],
      "2027-04-02",
    );
    expect(lots).toEqual([]);
    expect(skipped).toHaveLength(6);
  });
});

describe("the bond row among the holdings", () => {
  const today = "2027-04-02";
  const lots = [lot("A", {}, today), lot("B", { units: 5 }, today)];
  const bondRow = mkHolding({ symbol: "İSTİQRAZLAR", name: "İstiqrazlar", valueAzn: 2530, priceUsd: 1488 });
  const stock = mkHolding({ symbol: "NVDA", valueAzn: 1000, sector: "Texnologiya", ref13wUsd: 90 });
  const etf = mkHolding({ symbol: "SGOV", valueAzn: 500, sector: "İstiqraz", ref13wUsd: 99 });

  it("keeps the sheet's value and takes cost and result from the tab", () => {
    const [b, s] = withFundBonds([bondRow, stock], lots);
    expect(b.valueAzn).toBe(2530);
    expect(b.sector).toBe("İstiqraz");
    expect(b.costBasisAzn).toBeCloseTo(2500, 8);
    expect(b.bonds).toHaveLength(2);
    expect(s).toBe(stock);
  });

  it("survives an empty tab", () => {
    const [b] = withFundBonds([bondRow], []);
    expect(b.bonds).toBeUndefined();
    expect(b.valueAzn).toBe(2530);
  });

  it("groups several bonds and leaves a single one under its own name", () => {
    expect(fundBondRow(lots).bondBook?.lots).toHaveLength(2);
    expect(fundBondRow(lots.slice(0, 1))).toMatchObject({ name: "A", sharesHeld: 20 });
    expect(fundBondRow(undefined)).toEqual({});
  });

  it("is never looked up as a ticker; bond ETFs still are", () => {
    for (const s of ["İSTİQRAZLAR", "İstiqrazlar", "istiqrazlar", "ISTIQRAZ"])
      expect([s, isBondRowSymbol(s), isTickerSymbol(s)]).toEqual([s, true, false]);
    expect(isTickerSymbol("SGOV")).toBe(true);
    expect(isBondSector("İstiqraz")).toBe(true);
    expect(isBondSector("Texnologiya")).toBe(false);
  });

  it("stays out of the momentum ranking, bond ETFs included", () => {
    const items = buildMomentumItems(
      [{ ...bondRow, ref13wUsd: 1000 }, stock, etf],
      { ret4w: 0, ret13w: 0, retYtd: 0 } as never,
    );
    expect(items.map((i) => i.symbol)).toEqual(["NVDA"]);
  });

  it("has its own policy line, shown only once there is a bond", () => {
    const now = new Date("2027-04-02T08:00:00Z");
    expect(sleeveOf({ symbol: "SGOV", name: "ETF", sector: "İstiqraz ETF" } as never)).toBe("bonds");
    const has = (h: Parameters<typeof computePolicyReport>[0]) =>
      computePolicyReport(h, now).sleeves.find((r) => r.sleeve === "bonds");
    expect(has([stock])).toBeUndefined();
    expect(has(withFundBonds([bondRow, stock], lots))).toMatchObject({
      status: "ok",
      kind: "none",
      valueAzn: 2530,
    });
  });
});
