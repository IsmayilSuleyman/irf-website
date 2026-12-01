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
    [
      "QALİB SÜLEYMANOV", "2026-04-15", "0", "", "", "", "", "200", "200", "2027-01-06",
      "2026-11-02|300|Ödənildi|Noyabr ödənişi; 2026-11-05|25.12|Ödənildi|Noyabr ödənişi; " +
        "2026-11-30|300|Ödənildi|Dekabr ödənişi; 2027-01-06|200|Planlaşdırılır|Yanvar ödənişi;",
      "808.9", "2026-10-06", "12%",
    ],
    [
      "SEVİNC MƏMMƏDOVA", "2026-04-15", "0.3", "", "", "", "", "655", "73", "2026-12-10",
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
    const [qalib, sevinc] = await getBankAccounts();

    expect(qalib.loanTerms).toEqual({ principalAzn: 808.9, startDate: "2026-10-06", annualRatePct: 12 });
    expect(qalib.annualRatePct).toBeNull(); // the deposit rate stays the deposit's
    expect(qalib.outstandingLoanAzn).toBe(195.57);
    expect(qalib.monthlyPaymentAzn).toBe(197.89);
    expect(qalib.dailyLoan?.totalInterestAzn).toBe(14.11);

    expect(sevinc.loanTerms).toBeNull();
    expect(sevinc.dailyLoan).toBeUndefined();
    expect(sevinc.outstandingLoanAzn).toBe(655);
    expect(sevinc.paymentSchedule[1].amountAzn).toBe(73);
  });
});
