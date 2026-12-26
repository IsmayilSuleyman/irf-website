import { describe, expect, it } from "vitest";
import {
  buildMyHistory,
  buildUpcoming,
  sumHistory,
  type HistoryTrade,
  type MyHistoryInput,
} from "@/lib/myHistory";

// Invented people and figures throughout.
const ME = "AYDAN İSMAYILOVA";
const empty: MyHistoryInput = {
  userId: "me",
  holderName: ME,
  shares: [],
  trades: [],
  assets: [],
  assetLabels: { SPY: "S&P 500" },
  gold: [],
  bondTrades: [],
  bondPayments: [],
  accounts: [],
  interest: [],
  rewards: [],
};
const build = (over: Partial<MyHistoryInput>) => buildMyHistory({ ...empty, ...over });
const trade = (over: Partial<HistoryTrade>): HistoryTrade => ({
  id: "t1",
  buyerUserId: "me",
  sellerUserId: "other",
  buyerName: ME,
  sellerName: "BAŞQA ADAM",
  units: 3,
  price: 10,
  kind: "p2p",
  status: "settled",
  at: "2026-05-10T21:30:00Z",
  ...over,
});

describe("buildMyHistory", () => {
  it("drops everyone else's rows from every source", () => {
    const other = "BAŞQA ADAM";
    const rows = build({
      shares: [{ holderName: other, date: "2026-01-01", units: 1, price: 10 }],
      trades: [trade({ buyerUserId: "x", buyerName: "ÜÇÜNCÜ ADAM" })],
      assets: [{ holderName: other, date: "01.02.2026", symbol: "SPY", units: 1, priceUsd: 10, paidAzn: 17 }],
      gold: [{ holderName: other, date: "01.02.2026", title: "Qızıl", count: 1 }],
      bondTrades: [trade({ buyerUserId: "x", buyerName: "ÜÇÜNCÜ ADAM" })],
      accounts: [
        {
          name: other,
          paymentSchedule: [{ date: "2026-03-01", amountAzn: 20, status: "Ödənildi" }],
          loanTerms: { principalAzn: 100, startDate: "2026-02-01", annualRatePct: 12 },
        },
      ],
    });
    expect(rows).toEqual([]);
  });

  it("does not match a namesake whose login id differs", () => {
    expect(build({ trades: [trade({ buyerUserId: "x" })] })).toEqual([]);
  });

  it("signs share buys and sells from the holder's side, tolerating stray spaces", () => {
    const rows = build({
      shares: [
        { holderName: `${ME} `, date: "2026-01-05", units: 4, price: 12.5 },
        { holderName: ME, date: "2026-02-05", units: -1, price: 20 },
        { holderName: ME, date: "2026-01-01", units: 2, price: 0 },
      ],
    });
    expect(rows.map((r) => [r.date, r.title, r.amountAzn])).toEqual([
      ["2026-02-05", "Pay satışı", 20],
      ["2026-01-05", "Pay alışı", -50],
      ["2026-01-01", "Pay əldə edildi", null],
    ]);
  });

  it("dates trades by the Baku day, flags pending ones and skips cancelled", () => {
    const rows = build({
      trades: [
        trade({}),
        trade({ id: "t2", status: "pending", buyerUserId: "other", sellerUserId: "me", buyerName: "BAŞQA ADAM", sellerName: ME }),
        trade({ id: "t3", status: "cancelled" }),
      ],
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ date: "2026-05-11", amountAzn: -30 });
    expect(rows[1]).toMatchObject({ title: "Pay satışı", amountAzn: 30, pending: true });
    expect(sumHistory(rows)).toEqual({ paidAzn: 30, receivedAzn: 0 });
  });

  it("prices asset buys, gifts and sales", () => {
    const base = { holderName: ME, symbol: "SPY", priceUsd: 100 };
    const rows = build({
      assets: [
        { ...base, date: "05.03.2026", units: 0.5, paidAzn: 80 },
        { ...base, date: "04.03.2026", units: 0.00031, paidAzn: null },
        { ...base, date: "03.03.2026", units: 0.1, paidAzn: 0 },
        { ...base, date: "02.03.2026", units: -0.1, paidAzn: 16 },
        { ...base, date: "01.03.2026", units: -0.1, paidAzn: null },
      ],
    });
    expect(rows.map((r) => r.amountAzn)).toEqual([-80, -0.05, null, 16, 17]);
    expect(rows[0].title).toBe("S&P 500 (SPY) alışı");
    expect(rows[1].detail).toContain("0,00031 ədəd");
    expect(rows[3].title).toBe("S&P 500 (SPY) satışı");
  });

  it("does not show the bank's own bond issue as the owner's sale", () => {
    const issue = trade({ kind: "primary", buyerUserId: "x", buyerName: "BAŞQA ADAM", sellerUserId: null, sellerName: ME });
    expect(build({ bondTrades: [issue] })).toEqual([]);
    const own = { ...issue, buyerUserId: "me", buyerName: ME, seriesName: "A1" };
    expect(build({ bondTrades: [own] })).toMatchObject([{ title: "A1 alışı", amountAzn: -30 }]);
  });

  it("lists the loan and only its paid installments", () => {
    const rows = build({
      accounts: [
        {
          name: ME,
          loanTerms: { principalAzn: 200, startDate: "2026-01-10", annualRatePct: 12 },
          paymentSchedule: [
            { date: "2026-02-10", amountAzn: 50, status: "Ödənildi", interestAzn: 2 },
            { date: "2026-03-10", amountAzn: 50, status: "Ödəniləcək" },
          ],
        },
      ],
    });
    expect(rows.map((r) => [r.title, r.amountAzn])).toEqual([
      ["Kredit ödənişi", -50],
      ["Kredit alındı", 200],
    ]);
  });

  it("folds daily interest into one row a month and says what is unsettled", () => {
    const rows = build({
      interest: [
        { date: "2026-04-29", amountAzn: 0.1, settled: true },
        { date: "2026-04-30", amountAzn: 0.2, settled: true },
        { date: "2026-05-01", amountAzn: 0.3, settled: false },
      ],
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ date: "2026-05-01", amountAzn: 0.3 });
    expect(rows[0].detail).toContain("hələ köçürülməyib");
    expect(rows[1]).toMatchObject({ date: "2026-04-30", amountAzn: 0.3 });
    expect(rows[1].detail).toContain("depozitə köçürülüb");
  });

  it("keeps a row whose date can't be read, at the end", () => {
    const rows = build({
      shares: [
        { holderName: ME, date: "??", units: 1, price: 10 },
        { holderName: ME, date: "2026-01-05", units: 1, price: 10 },
      ],
    });
    expect(rows.map((r) => r.date)).toEqual(["2026-01-05", null]);
  });
});

describe("buildUpcoming", () => {
  const bond = { seriesId: "s", name: "A1", periodMonths: 3, nextCouponDate: "2026-04-01", couponAzn: 5 };
  it("takes the earliest unpaid installment and each bond's next coupon, soonest first", () => {
    const rows = buildUpcoming({
      holderName: ME,
      accounts: [
        {
          name: ME,
          paymentSchedule: [
            { date: "2026-05-10", amountAzn: 50, status: null },
            { date: "2026-03-10", amountAzn: 50, status: "Ödənildi" },
            { date: "2026-04-10", amountAzn: 40, status: "Ödəniləcək" },
          ],
        },
        { name: "BAŞQA ADAM", paymentSchedule: [{ date: "2026-01-10", amountAzn: 9, status: null }] },
      ],
      bonds: [bond, { ...bond, seriesId: "z", nextCouponDate: null }],
    });
    expect(rows).toMatchObject([
      { title: "A1 kuponu", rhythm: "3 aydan bir", date: "2026-04-01", amountAzn: 5 },
      { title: "Kredit ödənişi", rhythm: "2 qalıb", date: "2026-04-10", amountAzn: -40 },
    ]);
  });
});
