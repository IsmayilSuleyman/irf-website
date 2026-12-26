import { describe, expect, it } from "vitest";
import { computePolicyReport } from "@/lib/investmentPolicy";
import { buildMomentumItems } from "@/lib/momentumData";
import { parseFundData, withFundDeposits } from "@/lib/sheets";
import { isTickerSymbol } from "@/lib/yahoo";
import {
  fundDeposit,
  fundDepositBook,
  parseFundDepositRows,
} from "@/lib/fundDeposits";
import { mkHolding } from "./fixtures";

const base = {
  bank: "Nümunə Bank",
  amountAzn: 1000,
  shareSaleAzn: 0,
  rate: 0.1,
  startDate: "2027-01-01",
  maturityDate: "2028-01-01",
  lastInterestPaid: null as string | null,
};

describe("fundDeposit", () => {
  it("earns interest on actual days over 365", () => {
    const d = fundDeposit(base, "2027-03-15");
    expect(d.accruedAzn).toBeCloseTo((1000 * 0.1 * 73) / 365, 8);
    expect(d.valueAzn).toBeCloseTo(1020, 8);
  });

  it("leaves share-sale money and its interest out", () => {
    const d = fundDeposit({ ...base, shareSaleAzn: 400 }, "2027-03-15");
    expect(d.countedAzn).toBe(600);
    expect(d.valueAzn).toBeCloseTo(612, 8);
    expect(
      fundDeposit({ ...base, shareSaleAzn: 5000 }, "2027-03-15").valueAzn,
    ).toBe(0);
  });

  it("drops only the interest that was received, and keeps it as a gain", () => {
    const d = fundDeposit(
      { ...base, lastInterestPaid: "2027-03-15" },
      "2027-03-15",
    );
    expect(d.valueAzn).toBe(1000);
    expect(fundDepositBook([d]).pnlAzn).toBeCloseTo(20, 8);
  });

  it("stops at the end date and never starts early", () => {
    const end = fundDeposit(base, "2029-06-01");
    expect(end.valueAzn).toBeCloseTo(1100, 8);
    expect(end.dailyAzn).toBe(0);
    expect(fundDeposit(base, "2026-12-01").valueAzn).toBe(1000);
  });

  it("holds an interest-free deposit without dates at its amount", () => {
    const d = fundDeposit(
      { ...base, rate: 0, startDate: null, maturityDate: null },
      "2027-03-15",
    );
    expect(d).toMatchObject({ valueAzn: 1000, dailyAzn: 0, daysToMaturity: null });
  });
});

it("averages the rate by money", () => {
  const book = fundDepositBook([
    fundDeposit({ ...base, amountAzn: 3000, rate: 0 }, "2027-01-01"),
    fundDeposit(base, "2027-01-01"),
  ]);
  expect(book.avgRate).toBeCloseTo(0.025, 8);
  expect(book.lots[0].amountAzn).toBe(3000);
});

it("reads the tab, and reports rows it cannot trust", () => {
  const { lots, skipped } = parseFundDepositRows(
    [
      ["A", 1000, "", 0.1, "2027-01-01", "", ""],
      ["B", 500],
      [],
      ["C", "1000 ₼"],
      ["D", 1000, "", 10],
      ["E", 300, 300],
    ],
    "2027-01-11",
  );
  expect(lots.map((l) => l.bank)).toEqual(["A", "B"]);
  expect(skipped).toEqual(["C", "D"]);
});

describe("deposits in the fund", () => {
  const irf = (deposit: string) => [
    ["Ümumi Kapital:", "", "", " ₼10,000.00"],
    ["Borclu Kapital:", "", "", " ₼2,000.00"],
    ["", "Depozitlər", "", deposit],
    ["Xalis Kapital:", "", "", " ₼9,000.00"],
    ["Pay sayı:", "", "", "1000"],
    ["1 payın qiyməti:", "", "", " ₼9.0000"],
  ];
  const stock = mkHolding({ symbol: "NVDA", valueAzn: 3000, sector: "Texnologiya", ref13wUsd: 90 });
  const cash = mkHolding({ symbol: "Cash", valueAzn: 0, isCash: true, sector: "Nağd pul" });
  const lots = [fundDeposit(base, "2027-03-15")];

  it("count in the total, which then agrees with the net capital", () => {
    const f = parseFundData(irf(" ₼1,000.00"), []);
    expect(f.totalCapital).toBe(11000);
    expect(f.totalCapital - f.debtCapital).toBe(f.netCapital);
    expect(parseFundData(irf(" ₼0.00"), []).totalCapital).toBe(10000);
    expect(parseFundData([], []).totalCapital).toBe(0);
  });

  it("change nothing while the sheet says zero", () => {
    const h = [stock, cash];
    expect(withFundDeposits(h, 0, lots)).toBe(h);
  });

  it("are one holding at the sheet's value, never part of Cash", () => {
    const all = withFundDeposits([stock, cash], 1020, lots);
    const d = all.find((h) => h.sector === "Depozit")!;
    expect(d).toMatchObject({ valueAzn: 1020, costBasisAzn: 1000, isCash: false });
    expect(d.totalPnlUsd).toBeCloseTo(20, 8);
    expect(all.reduce((s, h) => s + h.percent, 0)).toBeCloseTo(1, 8);
    expect(all.find((h) => h.isCash)!.valueAzn).toBe(0);
    expect(isTickerSymbol(d.symbol)).toBe(false);
    const ranked = buildMomentumItems(all, { ret4w: 0, ret13w: 0, retYtd: 0 } as never);
    expect(ranked.map((i) => i.symbol)).toEqual(["NVDA"]);
  });

  it("keep the total when the tab cannot be read", () => {
    const d = withFundDeposits([stock], 1020, []).find((h) => h.sector === "Depozit")!;
    expect(d).toMatchObject({ valueAzn: 1020, costBasisAzn: 1020, changePct: null });
    expect(d.deposits).toBeUndefined();
  });

  it("have their own policy line without a limit", () => {
    const now = new Date("2027-03-15T08:00:00Z");
    const line = (h: Parameters<typeof computePolicyReport>[0]) =>
      computePolicyReport(h, now).sleeves.find((r) => r.sleeve === "deposits");
    expect(line([stock])).toBeUndefined();
    expect(line(withFundDeposits([stock], 1020, lots))).toMatchObject({
      kind: "none",
      status: "ok",
      valueAzn: 1020,
    });
  });
});
