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

// Qalib's real loan: 808,9 ₼ on 6 Oct 2026 at 12 % a year for 3 months.
// The old fixed schedule was 3 × 275,04 = 825,12 ₼ (16,22 ₼ interest)
// whenever he paid; he paid 300 on 2 Nov, 25,12 on 5 Nov, 300 on 30 Nov.
const QALIB_TERMS: DailyLoanTerms = { principalAzn: 808.9, startDate: "2026-10-06", annualRatePct: 12 };
const QALIB_SCHEDULE = [
  row("2026-11-02", 300, PAID),
  row("2026-11-05", 25.12, PAID),
  row("2026-11-30", 300, PAID),
  row("2027-01-06", 200),
];

describe("computeDailyLoan", () => {
  it("charges interest on the remaining principal, day by day, interest first", () => {
    const s = computeDailyLoan(QALIB_TERMS, QALIB_SCHEDULE, TODAY);
    // 6 Oct → 2 Nov = 27 days on 808,9 ₼ at 12 %: 808,9·0,12·27/365 = 7,18 ₼.
    expect(s.schedule[0]).toMatchObject({ amountAzn: 300, interestAzn: 7.18, principalAzn: 292.82, projected: false });
    // 2 Nov → 5 Nov = 3 days on 516,08 ₼: 0,51 ₼.
    expect(s.schedule[1]).toMatchObject({ amountAzn: 25.12, interestAzn: 0.51, principalAzn: 24.61, projected: false });
    // 5 Nov → 30 Nov = 25 days on 491,47 ₼: 4,04 ₼.
    expect(s.schedule[2]).toMatchObject({ amountAzn: 300, interestAzn: 4.04, principalAzn: 295.96, projected: false });
    expect(s.principalRemainingAzn).toBe(195.51);
    // One day (30 Nov → 1 Dec) on 195,51 ₼.
    expect(s.accruedInterestAzn).toBe(0.06);
    expect(s.payoffTodayAzn).toBe(195.57);
    expect(s.dailyInterestAzn).toBe(0.06);
    expect(s.asOf).toBe("2026-12-01");
  });

  it("re-prices the unpaid row so the early payments actually cut the interest", () => {
    const s = computeDailyLoan(QALIB_TERMS, QALIB_SCHEDULE, TODAY);
    // 30 Nov → 6 Jan = 37 days on 195,51 ₼: 2,38 ₼ → the last payment is 197,89 ₼, not 200.
    expect(s.schedule[3]).toMatchObject({ amountAzn: 197.89, interestAzn: 2.38, principalAzn: 195.51, projected: true });
    expect(s.interestPaidAzn).toBe(11.73);
    expect(s.totalInterestAzn).toBe(14.11); // vs the fixed 16,22 ₼ of the old 3 × 275,04 schedule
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
    expect(parseDailyLoanTerms(808.9, "2026-10-06", 12)).toEqual(QALIB_TERMS);
    expect(parseDailyLoanTerms(800, "2026-10-06", null)).toBeNull();
    expect(parseDailyLoanTerms(800, null, 9)).toBeNull();
    expect(parseDailyLoanTerms(0, "2026-10-06", 9)).toBeNull();
    expect(parseDailyLoanTerms(800, "not a date", 9)).toBeNull();
    expect(parseDailyLoanTerms(800, "06.10.2026", 0)).not.toBeNull();
  });
});

function mkAccount(over: Partial<BankAccount> = {}): BankAccount {
  return {
    annualRatePct: null,
    depositedAzn: 0,
    maturityBonusAzn: null,
    maturityDate: null,
    monthlyPaymentAzn: null,
    name: "QALİB SÜLEYMANOV",
    netAzn: -200,
    nextPaymentDate: "2027-01-06",
    outstandingLoanAzn: 200,
    paymentSchedule: QALIB_SCHEDULE,
    termMonths: null,
    updatedAt: null,
    ...over,
  };
}

describe("withDailyLoanInterest", () => {
  it("leaves a legacy loan exactly as the Sheet has it", () => {
    const legacy = mkAccount();
    expect(withDailyLoanInterest(legacy, TODAY)).toBe(legacy);
    expect(loanPrincipalOf(legacy)).toBe(200);
  });

  it("swaps in the derived balance, installment and schedule for a daily loan", () => {
    const acc = withDailyLoanInterest(mkAccount({ loanTerms: QALIB_TERMS }), TODAY);
    expect(acc.outstandingLoanAzn).toBe(195.57);
    expect(acc.netAzn).toBe(-195.57);
    expect(acc.monthlyPaymentAzn).toBe(197.89);
    expect(acc.nextPaymentDate).toBe("2027-01-06");
    expect(acc.paymentSchedule[3].amountAzn).toBe(197.89);
    expect(loanPrincipalOf(acc)).toBe(195.51);
  });
});

describe("money flow with a daily loan", () => {
  it("names the borrower when the principal-only snapshot drops by a payment's principal part", () => {
    const acc = withDailyLoanInterest(mkAccount({ loanTerms: QALIB_TERMS }), TODAY);
    const events = buildMoneyFlow({
      today: TODAY,
      snapshots: [
        { date: "2026-11-29", depositsAzn: 0, loansAzn: 491.47 },
        { date: "2026-11-30", depositsAzn: 0, loansAzn: 195.51 },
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
    expect(events[0]).toMatchObject({ amountAzn: 295.96, person: "QALİB SÜLEYMANOV" });
  });
});
