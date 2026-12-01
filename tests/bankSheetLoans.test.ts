import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// End-to-end through the Sheet reader: the BankAccounts tab as it really is
// (A–K) plus the three daily-loan columns, served by a mocked Sheets API.
// Guards the header matching — "LoanRatePct" must not be taken for the
// deposit's "AnnualRatePct", nor "LoanPrincipal" for the "loan" balance.
const { ROWS } = vi.hoisted(() => ({
  ROWS: [
    [
      "name", "updatedAt", "deposit", "AnnualRatePct", "TermMonths", "MaturityBonusAZN",
      "MaturityDate", "loan", "MonthlyPaymentAZN", "NextPaymentDate", "PaymentSchedule",
      "LoanPrincipal", "LoanStartDate", "LoanRatePct",
    ],
    // A made-up daily-interest loan (the same one tests/loanInterest uses)…
    [
      "BORCALAN A", "2026-09-30", "0", "", "", "", "", "280", "280", "2026-12-31",
      "2026-10-31|400|Ödənildi|Oktyabr ödənişi; 2026-11-03|50|Ödənildi|Noyabr ödənişi; " +
        "2026-11-30|300|Ödənildi|Noyabr ödənişi; 2026-12-31|280|Planlaşdırılır|Dekabr ödənişi;",
      "1000", "2026-09-30", "12%",
    ],
    // …and a legacy loan with the three cells left blank.
    [
      "BORCALAN B", "2026-09-01", "0.3", "", "", "", "", "146", "73", "2026-12-10",
      "2026-11-10|73|Ödənildi|Noyabr ödənişi;2026-12-10|73|Planlaşdırılır|Dekabr ödənişi",
    ],
  ],
}));

vi.mock("@googleapis/sheets", () => ({
  sheets: () => ({
    spreadsheets: { values: { get: async () => ({ data: { values: ROWS } }) } },
  }),
  auth: { GoogleAuth: class {} },
}));
vi.mock("@/lib/googleAuth", () => ({ getSheetsReadAuth: () => ({}) }));

beforeAll(() => {
  process.env.SHEET_ID = "test-sheet";
  process.env.BANK_SHEET_TAB = "BankAccounts";
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T06:00:00Z"));
});
afterAll(() => {
  vi.useRealTimers();
});

describe("getBankAccounts with daily-loan columns", () => {
  it("runs the filled row on daily interest and leaves the blank one alone", async () => {
    const { getBankAccounts } = await import("@/lib/bank");
    const [daily, legacy] = await getBankAccounts();

    expect(daily.loanTerms).toEqual({ principalAzn: 1000, startDate: "2026-09-30", annualRatePct: 12 });
    expect(daily.annualRatePct).toBeNull(); // the deposit rate stays the deposit's
    expect(daily.outstandingLoanAzn).toBe(265.86);
    expect(daily.monthlyPaymentAzn).toBe(268.48);
    expect(daily.dailyLoan?.totalInterestAzn).toBe(18.48);

    expect(legacy.loanTerms).toBeNull();
    expect(legacy.dailyLoan).toBeUndefined();
    expect(legacy.outstandingLoanAzn).toBe(146);
    expect(legacy.paymentSchedule[1].amountAzn).toBe(73);
  });
});
