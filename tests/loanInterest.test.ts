import { describe, expect, it } from "vitest";
import {
  computeDailyLoan,
  loanPrincipalOf,
  parseDailyLoanTerms,
  withDailyLoanInterest,
  type DailyLoanTerms,
  type LoanScheduleInput,
} from "@/lib/loanInterest";
import { buildMoneyFlow } from "@/lib/bankFlows";
import type { BankAccount } from "@/lib/bank";

// 1 Dec 2026, mid-morning in Baku.
const TODAY = new Date("2026-12-01T06:00:00Z");

const PAID = "Ödənildi";
const PLANNED = "Planlaşdırılır";
const row = (date: string, amountAzn: number | null, status: string | null = PLANNED): LoanScheduleInput => ({
  date,
  amountAzn,
  status,
  label: null,
});

// A made-up loan: 1.000 ₼ on 30 Sep 2026 at 12 % a year, paid back early
// and unevenly (400, then 50 three days later, then 300), with one 280 ₼
// row still planned. The day gaps (31, 3, 27, then 31) keep the interest
// easy to check by hand.
const LOAN_TERMS: DailyLoanTerms = { principalAzn: 1000, startDate: "2026-09-30", annualRatePct: 12 };
const LOAN_SCHEDULE = [
  row("2026-10-31", 400, PAID),
  row("2026-11-03", 50, PAID),
  row("2026-11-30", 300, PAID),
  row("2026-12-31", 280),
];
const BORROWER = "BORCALAN A";

describe("computeDailyLoan", () => {
  it("charges interest on the remaining principal, day by day, interest first", () => {
    const s = computeDailyLoan(LOAN_TERMS, LOAN_SCHEDULE, TODAY);
    // 30 Sep → 31 Oct = 31 days on 1.000 ₼ at 12 %: 1000·0,12·31/365 = 10,19 ₼.
    expect(s.schedule[0]).toMatchObject({ amountAzn: 400, interestAzn: 10.19, principalAzn: 389.81, projected: false });
    // 31 Oct → 3 Nov = 3 days on 610,19 ₼: 0,60 ₼.
    expect(s.schedule[1]).toMatchObject({ amountAzn: 50, interestAzn: 0.6, principalAzn: 49.4, projected: false });
    // 3 Nov → 30 Nov = 27 days on 560,79 ₼: 4,98 ₼.
    expect(s.schedule[2]).toMatchObject({ amountAzn: 300, interestAzn: 4.98, principalAzn: 295.02, projected: false });
    expect(s.principalRemainingAzn).toBe(265.77);
    // One day (30 Nov → 1 Dec) on 265,77 ₼.
    expect(s.accruedInterestAzn).toBe(0.09);
    expect(s.payoffTodayAzn).toBe(265.86);
    expect(s.dailyInterestAzn).toBe(0.09);
    expect(s.asOf).toBe("2026-12-01");
  });

  it("re-prices the unpaid row so the early payments actually cut the interest", () => {
    const s = computeDailyLoan(LOAN_TERMS, LOAN_SCHEDULE, TODAY);
    // 30 Nov → 31 Dec = 31 days on 265,77 ₼: 2,71 ₼ → the last payment is 268,48 ₼, not the planned 280.
    expect(s.schedule[3]).toMatchObject({ amountAzn: 268.48, interestAzn: 2.71, principalAzn: 265.77, projected: true });
    expect(s.interestPaidAzn).toBe(15.77);
    expect(s.totalInterestAzn).toBe(18.48);
  });

  it("splits a fresh loan into equal installments that land exactly on zero", () => {
    const terms = { principalAzn: 1000, startDate: "2027-01-01", annualRatePct: 12 };
    const s = computeDailyLoan(
      terms,
      [row("2027-02-01", 0), row("2027-03-01", 0), row("2027-04-01", 0)],
      new Date("2026-12-20T08:00:00Z"),
    );
    const amounts = s.schedule.map((r) => r.amountAzn!);
    expect(amounts[0]).toBe(amounts[1]);
    expect(Math.abs(amounts[2] - amounts[0])).toBeLessThanOrEqual(0.02);
    const principal = s.schedule.reduce((sum, r) => sum + r.principalAzn, 0);
    expect(Math.round(principal * 100) / 100).toBe(1000);
    for (const r of s.schedule) {
      expect(Math.round((r.principalAzn + r.interestAzn) * 100) / 100).toBe(r.amountAzn);
    }
    // Before the start date nothing has accrued yet.
    expect(s.accruedInterestAzn).toBe(0);
    expect(s.payoffTodayAzn).toBe(1000);
  });

  it("paying earlier means less interest than paying on the due date", () => {
    const terms = { principalAzn: 600, startDate: "2026-09-01", annualRatePct: 12 };
    const onTime = computeDailyLoan(terms, [row("2026-10-01", 300, PAID), row("2026-11-01", 0)], TODAY);
    const early = computeDailyLoan(terms, [row("2026-09-15", 300, PAID), row("2026-11-01", 0)], TODAY);
    expect(early.totalInterestAzn).toBeLessThan(onTime.totalInterestAzn);
  });

  it("prices an overdue row as if paid today, so it grows while late", () => {
    const terms = { principalAzn: 100, startDate: "2026-10-01", annualRatePct: 10 };
    const s = computeDailyLoan(terms, [row("2026-11-01", 0)], TODAY);
    // 1 Oct → 1 Dec (today) = 61 days: 100·0.10·61/365 = 1,67 ₼.
    expect(s.schedule[0]).toMatchObject({ amountAzn: 101.67, interestAzn: 1.67, projected: true });
    const tomorrow = computeDailyLoan(terms, [row("2026-11-01", 0)], new Date("2026-12-02T06:00:00Z"));
    expect(tomorrow.schedule[0].amountAzn).toBe(101.7);
  });

  it("carries unpaid interest without compounding it", () => {
    const terms = { principalAzn: 1000, startDate: "2026-10-01", annualRatePct: 36.5 };
    // 30 days → 30 ₼ interest; a 10 ₼ payment leaves 20 ₼ owed, principal untouched.
    const s = computeDailyLoan(terms, [row("2026-10-31", 10, PAID)], TODAY);
    expect(s.schedule[0]).toMatchObject({ interestAzn: 10, principalAzn: 0 });
    expect(s.principalRemainingAzn).toBe(1000);
    // 31 Oct → 1 Dec = 31 more days on 1000 ₼ = 31 ₼, plus the 20 ₼ carried.
    expect(s.accruedInterestAzn).toBe(51);
  });

  it("a fully repaid loan drops its leftover planned rows and reports overpayment", () => {
    const terms = { principalAzn: 100, startDate: "2026-11-01", annualRatePct: 0 };
    const s = computeDailyLoan(terms, [row("2026-11-10", 105, PAID), row("2026-12-10", 50)], TODAY);
    expect(s.payoffTodayAzn).toBe(0);
    expect(s.overpaidAzn).toBe(5);
    expect(s.schedule).toHaveLength(1);
  });

  it("a 0 % loan splits the principal evenly", () => {
    const terms = { principalAzn: 300, startDate: "2026-12-01", annualRatePct: 0 };
    const s = computeDailyLoan(terms, [row("2027-01-01", 0), row("2027-02-01", 0), row("2027-03-01", 0)], TODAY);
    expect(s.schedule.map((r) => r.amountAzn)).toEqual([100, 100, 100]);
    expect(s.totalInterestAzn).toBe(0);
  });

  it("keeps the timeline in date order even when an unpaid row precedes a paid one", () => {
    const terms = { principalAzn: 200, startDate: "2026-09-01", annualRatePct: 9 };
    const s = computeDailyLoan(
      terms,
      [row("2026-10-01", 0), row("2026-11-01", 100, PAID)],
      TODAY,
    );
    expect(s.schedule.map((r) => r.date)).toEqual(["2026-10-01", "2026-11-01"]);
  });
});

describe("parseDailyLoanTerms", () => {
  it("needs all three cells, but an explicit 0 % is a valid rate", () => {
    expect(parseDailyLoanTerms(1000, "2026-09-30", 12)).toEqual(LOAN_TERMS);
    expect(parseDailyLoanTerms(1000, "2026-09-30", null)).toBeNull();
    expect(parseDailyLoanTerms(1000, null, 12)).toBeNull();
    expect(parseDailyLoanTerms(0, "2026-09-30", 12)).toBeNull();
    expect(parseDailyLoanTerms(1000, "not a date", 12)).toBeNull();
    expect(parseDailyLoanTerms(1000, "30.09.2026", 0)).not.toBeNull();
  });
});

function mkAccount(over: Partial<BankAccount> = {}): BankAccount {
  return {
    annualRatePct: null,
    depositedAzn: 0,
    maturityBonusAzn: null,
    maturityDate: null,
    monthlyPaymentAzn: null,
    name: BORROWER,
    netAzn: -280,
    nextPaymentDate: "2026-12-31",
    outstandingLoanAzn: 280,
    paymentSchedule: LOAN_SCHEDULE,
    termMonths: null,
    updatedAt: null,
    ...over,
  };
}

describe("withDailyLoanInterest", () => {
  it("leaves a legacy loan exactly as the Sheet has it", () => {
    const legacy = mkAccount();
    expect(withDailyLoanInterest(legacy, TODAY)).toBe(legacy);
    expect(loanPrincipalOf(legacy)).toBe(280);
  });

  it("swaps in the derived balance, installment and schedule for a daily loan", () => {
    const acc = withDailyLoanInterest(mkAccount({ loanTerms: LOAN_TERMS }), TODAY);
    expect(acc.outstandingLoanAzn).toBe(265.86);
    expect(acc.netAzn).toBe(-265.86);
    expect(acc.monthlyPaymentAzn).toBe(268.48);
    expect(acc.nextPaymentDate).toBe("2026-12-31");
    expect(acc.paymentSchedule[3].amountAzn).toBe(268.48);
    expect(loanPrincipalOf(acc)).toBe(265.77);
  });
});

describe("money flow with a daily loan", () => {
  it("names the borrower when the principal-only snapshot drops by a payment's principal part", () => {
    const acc = withDailyLoanInterest(mkAccount({ loanTerms: LOAN_TERMS }), TODAY);
    const events = buildMoneyFlow({
      today: TODAY,
      snapshots: [
        { date: "2026-11-29", depositsAzn: 0, loansAzn: 560.79 },
        { date: "2026-11-30", depositsAzn: 0, loansAzn: 265.77 },
      ],
      live: null,
      accounts: [acc],
      bondTrades: [],
      bondPayments: [],
      interest: [],
      rewards: [],
      assets: [],
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ amountAzn: 295.02, person: BORROWER });
  });
});
