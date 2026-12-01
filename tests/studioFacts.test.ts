import { describe, expect, it } from "vitest";
import { DEFAULT_TERMS, type ProductTerm } from "@/lib/bankTermsData";
import {
  CASH_SECTOR,
  OTHER_SECTOR,
  azDate,
  azn,
  cheapestSpan,
  creditRows,
  joinOr,
  liquidityRatioPct,
  looseNumber,
  navChanges,
  ratePct,
  sampleTerms,
  sectorSlices,
  signedPct,
  thinNav,
  topTerm,
  upperAz,
} from "@/lib/studio/facts";
import type { NavDot } from "@/lib/studio/types";

const NBSP = " ";

// Tiers with no free span — every rate is above zero.
const PAID_CREDIT: ProductTerm[] = [9, 9, 9, 10, 10, 10, 11, 11, 12, 12, 12, 13].map(
  (annualRatePct, i) => ({ termMonths: i + 1, annualRatePct }),
);

describe("formatting", () => {
  it("upper-cases the dotted and dotless i the Azerbaijani way", () => {
    expect(upperAz("kredit")).toBe("KREDİT");
    expect(upperAz("qızıl")).toBe("QIZIL");
    expect(upperAz("İsmayıl Maliyyə Xidmətləri")).toBe("İSMAYIL MALİYYƏ XİDMƏTLƏRİ");
  });

  it("prints rates with a comma and no trailing zeros", () => {
    expect(ratePct(6.9)).toBe("6,9%");
    expect(ratePct(16)).toBe("16%");
    expect(ratePct(2.15)).toBe("2,15%");
    expect(ratePct(6.94, 1)).toBe("6,9%");
    expect(ratePct(12.0, 1)).toBe("12%");
  });

  it("signs a change and never prints a signed zero", () => {
    expect(signedPct(0.184)).toBe("+18,4%");
    expect(signedPct(-0.032)).toBe("−3,2%");
    expect(signedPct(1.9387)).toBe("+193,9%");
    expect(signedPct(0.0002)).toBe("0%");
    expect(signedPct(-0.0002)).toBe("0%");
  });

  it("keeps the manat sign on a non-breaking space", () => {
    expect(azn(0.1)).toBe(`0,10${NBSP}₼`);
    expect(azn(1234.5)).toBe(`1.234,50${NBSP}₼`);
    expect(azn(25, 0)).toBe(`25${NBSP}₼`);
  });

  it("writes dates out in Azerbaijani", () => {
    expect(azDate("2026-12-01")).toBe("1 dekabr 2026");
    expect(azDate("2027-06-12", true)).toBe("12 iyn 2027");
    expect(azDate("2026-12-01T10:00:00Z")).toBe("1 dekabr 2026");
    expect(azDate("yoxdur")).toBe("yoxdur");
  });

  it("finds the first number in a typed figure", () => {
    expect(looseNumber("87,5%")).toBe(87.5);
    expect(looseNumber("illik 16%-dək")).toBe(16);
    expect(looseNumber("−3,2%")).toBe(-3.2);
    expect(looseNumber("—")).toBeNull();
  });

  it("joins terms as a spoken list", () => {
    expect(joinOr([3, 6, 9, 12])).toBe("3, 6, 9 və ya 12");
    expect(joinOr([12])).toBe("12");
    expect(joinOr([])).toBe("");
  });
});

describe("rate tiers", () => {
  it("names the highest tier, the longest one on a tie", () => {
    expect(topTerm(DEFAULT_TERMS.deposit)).toEqual({ termMonths: 12, annualRatePct: 16 });
    expect(
      topTerm([
        { termMonths: 6, annualRatePct: 14 },
        { termMonths: 3, annualRatePct: 14 },
      ]),
    ).toEqual({ termMonths: 6, annualRatePct: 14 });
    expect(topTerm([])).toBeNull();
  });

  it("finds the span that shares the lowest rate", () => {
    expect(cheapestSpan(DEFAULT_TERMS.credit)).toEqual({ from: 1, to: 3, ratePct: 0 });
    expect(cheapestSpan(PAID_CREDIT)).toEqual({ from: 1, to: 3, ratePct: 9 });
    expect(cheapestSpan([])).toBeNull();
  });

  it("tells the credit ladder in three rows", () => {
    expect(creditRows(DEFAULT_TERMS.credit)).toEqual([
      { term: "1–3 ay", rate: "0%", hi: true },
      { term: "6 ay", rate: "1,5%", hi: false },
      { term: "12 ay", rate: "6,9%", hi: false },
    ]);
    expect(creditRows(PAID_CREDIT)).toEqual([
      { term: "1–3 ay", rate: "9%", hi: true },
      { term: "6 ay", rate: "10%", hi: false },
      { term: "12 ay", rate: "13%", hi: false },
    ]);
  });

  it("copes with one tier, a flat ladder and none at all", () => {
    expect(creditRows([{ termMonths: 6, annualRatePct: 5 }])).toEqual([
      { term: "6 ay", rate: "5%", hi: true },
    ]);
    expect(
      creditRows([
        { termMonths: 3, annualRatePct: 5 },
        { termMonths: 6, annualRatePct: 5 },
      ]),
    ).toEqual([{ term: "3–6 ay", rate: "5%", hi: true }]);
    expect(
      creditRows([
        { termMonths: 3, annualRatePct: 5 },
        { termMonths: 6, annualRatePct: 7 },
      ]),
    ).toEqual([
      { term: "3 ay", rate: "5%", hi: true },
      { term: "6 ay", rate: "7%", hi: false },
    ]);
    expect(creditRows([])).toEqual([]);
  });

  it("samples a long ladder down, always keeping both ends", () => {
    const picks = sampleTerms(DEFAULT_TERMS.credit, 6);
    expect(picks).toHaveLength(6);
    expect(picks[0].termMonths).toBe(1);
    expect(picks[5].termMonths).toBe(12);
    expect(sampleTerms(DEFAULT_TERMS.deposit, 6)).toHaveLength(4);
  });
});

describe("unit-price history", () => {
  const TODAY = "2026-12-01";
  const dot = (d: string, p: number): NavDot => ({ d, p });

  it("measures each period from the last price on or before its start", () => {
    const nav = [
      dot("2025-06-01", 10),
      dot("2025-11-30", 12),
      dot("2025-12-31", 15),
      dot("2026-09-01", 20),
      dot("2026-11-01", 25),
      dot("2026-12-01", 30),
    ];
    const c = navChanges(nav, 30, TODAY);
    expect(c.m1).toEqual({ pct: (30 - 25) / 25, fromIso: "2026-11-01" });
    expect(c.m3).toEqual({ pct: (30 - 20) / 20, fromIso: "2026-09-01" });
    expect(c.ytd).toEqual({ pct: (30 - 15) / 15, fromIso: "2025-12-31" });
    expect(c.y1).toEqual({ pct: (30 - 12) / 12, fromIso: "2025-11-30" });
    expect(c.all).toEqual({ pct: (30 - 10) / 10, fromIso: "2025-06-01" });
  });

  it("has no figure for a period the history does not reach back to", () => {
    const nav = [dot("2026-10-20", 10), dot("2026-12-01", 11)];
    const c = navChanges(nav, 11, TODAY);
    expect(c.m1).toEqual({ pct: (11 - 10) / 10, fromIso: "2026-10-20" });
    expect(c.m3).toBeNull();
    expect(c.ytd).toBeNull();
    expect(c.y1).toBeNull();
    expect(c.all).not.toBeNull();
  });

  it("gives nothing for an empty or single-point history", () => {
    expect(Object.values(navChanges([], 10, TODAY)).every((c) => c === null)).toBe(true);
    expect(navChanges([dot(TODAY, 10)], 10, TODAY).all).toBeNull();
  });

  it("thins a long series but keeps its ends and the reference days", () => {
    const nav = Array.from({ length: 1000 }, (_, i) =>
      dot(new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10), 10 + i),
    );
    const anchor = nav[333].d;
    const thin = thinNav(nav, 100, new Set([anchor]));
    expect(thin.length).toBeLessThanOrEqual(101);
    expect(thin[0]).toBe(nav[0]);
    expect(thin[thin.length - 1]).toBe(nav[999]);
    expect(thin.some((p) => p.d === anchor)).toBe(true);
    // Still in date order.
    expect(thin.every((p, i) => i === 0 || p.d > thin[i - 1].d)).toBe(true);
  });

  it("returns a short series untouched", () => {
    const nav = [dot("2026-01-01", 1), dot("2026-01-02", 2)];
    expect(thinNav(nav, 100)).toBe(nav);
  });
});

describe("sector weights", () => {
  it("groups by sector, names the cash bucket and normalises", () => {
    const { slices, sectorCount } = sectorSlices([
      { sector: "Texnologiya", percent: 0.3, isCash: false },
      { sector: "Texnologiya", percent: 0.2, isCash: false },
      { sector: "Maliyyə", percent: 0.25, isCash: false },
      { sector: "Cash", percent: 0.25, isCash: true },
    ]);
    expect(slices).toEqual([
      { name: "Texnologiya", pct: 0.5 },
      { name: "Maliyyə", pct: 0.25 },
      { name: CASH_SECTOR, pct: 0.25 },
    ]);
    // Cash is a slice, not a sector.
    expect(sectorCount).toBe(2);
  });

  it("folds the tail and the unnamed into Digər", () => {
    const rows = ["A", "B", "C", "D", "E", "F", "G"].map((sector, i) => ({
      sector,
      percent: 7 - i,
      isCash: false,
    }));
    rows.push({ sector: "", percent: 2, isCash: false });
    const { slices, sectorCount } = sectorSlices(rows, 3);
    expect(slices.map((s) => s.name)).toEqual(["A", "B", "C", OTHER_SECTOR]);
    expect(slices.reduce((s, x) => s + x.pct, 0)).toBeCloseTo(1);
    expect(slices[3].pct).toBeCloseTo((4 + 3 + 2 + 1 + 2) / 30);
    expect(sectorCount).toBe(7);
  });

  it("has nothing to show for an empty or zero-weight book", () => {
    expect(sectorSlices([])).toEqual({ slices: [], sectorCount: 0 });
    expect(sectorSlices([{ sector: "A", percent: 0, isCash: false }]).slices).toEqual([]);
  });
});

describe("liquidityRatioPct", () => {
  it("is the free share of everything raised", () => {
    expect(liquidityRatioPct(800, 200, 250)).toBe(75);
    expect(liquidityRatioPct(1000, 0, 0)).toBe(100);
  });

  it("is unknown when nothing has been raised", () => {
    expect(liquidityRatioPct(0, 0, 0)).toBeNull();
  });
});
