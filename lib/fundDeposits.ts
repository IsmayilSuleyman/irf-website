// Bank deposits the FUND counts as its own money: any bank, İsmayılBank
// included. Money waiting in the fund's account is not a deposit; it stays in
// the Watchlist's Cash row.
//
// The sheet decides the money: IRF row "Depozitlər" sums the "Depozitlər" tab
// and the unit price formula adds that row to the capital. This module reads
// the tab's rows and repeats its value rule, so the details on screen add up.
//
// Money from selling İRF shares belongs to the seller, not to the fund. When
// some of it sits on a listed deposit, column C takes it out of the count.
//
// The same rule as the tab's value formula (row 2, column H), interest on
// actual days over 365:
//   =IF(COUNT(B2)=0,"",LET(own,MAX(0,B2-N(C2)),since,IF(G2="",E2,G2),
//     upto,IF(F2="",TODAY(),MIN(TODAY(),F2)),
//     own+IF(OR(N(D2)=0,since=""),0,own*D2*MAX(0,upto-since)/365)))
//
// Pure and client-safe. Dates are "YYYY-MM-DD".

import { parseSheetDateMs } from "@/lib/sheetDates";

export const DEPOSIT_SECTOR = "Depozit";
/** Not a sheet symbol: the holding is built from the IRF tab's own row. */
export const DEPOSIT_SYMBOL = "DEPOZİTLƏR";

export function isDepositSector(sector: string | null | undefined): boolean {
  return /depozit|deposit/i.test(sector ?? "");
}

export type FundDeposit = {
  bank: string;
  /** What the account holds. */
  amountAzn: number;
  /** Money from İRF share sales inside it; never the fund's. */
  shareSaleAzn: number;
  /** amount − shareSale: the part the fund counts. */
  countedAzn: number;
  /** Yearly rate as a fraction; zero when it pays nothing. */
  rate: number;
  startDate: string | null;
  /** Null = on demand, no end date. */
  maturityDate: string | null;
  /** Interest up to this day has left the value: paid out, or added to the
   *  amount. Null until the first time. */
  lastInterestPaid: string | null;
  accruedAzn: number;
  receivedAzn: number;
  dailyAzn: number;
  valueAzn: number;
  daysToMaturity: number | null;
};

export type FundDepositBook = {
  /** Biggest first. */
  lots: FundDeposit[];
  countedAzn: number;
  shareSaleAzn: number;
  valueAzn: number;
  accruedAzn: number;
  dailyAzn: number;
  pnlAzn: number;
  /** Rates averaged by money, zero-rate deposits included. */
  avgRate: number;
};

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) =>
  Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS));

type DepositTerms = Pick<
  FundDeposit,
  | "bank"
  | "amountAzn"
  | "shareSaleAzn"
  | "rate"
  | "startDate"
  | "maturityDate"
  | "lastInterestPaid"
>;

export function fundDeposit(t: DepositTerms, today: string): FundDeposit {
  const countedAzn = Math.max(0, t.amountAzn - t.shareSaleAzn);
  const matured = t.maturityDate != null && today >= t.maturityDate;
  const until = matured ? (t.maturityDate as string) : today;
  const since = t.lastInterestPaid ?? t.startDate;
  const perDay = (countedAzn * t.rate) / 365;
  const accruedAzn = since ? perDay * daysBetween(since, until) : 0;
  const receivedAzn =
    t.startDate && t.lastInterestPaid
      ? perDay * daysBetween(t.startDate, t.lastInterestPaid)
      : 0;
  return {
    ...t,
    countedAzn,
    accruedAzn,
    receivedAzn,
    dailyAzn: since && !matured ? perDay : 0,
    valueAzn: countedAzn + accruedAzn,
    daysToMaturity: t.maturityDate ? daysBetween(today, t.maturityDate) : null,
  };
}

export function fundDepositBook(input: FundDeposit[]): FundDepositBook {
  const lots = [...input].sort((a, b) => b.valueAzn - a.valueAzn);
  const sum = (f: (d: FundDeposit) => number) =>
    lots.reduce((s, d) => s + f(d), 0);
  const countedAzn = sum((d) => d.countedAzn);
  return {
    lots,
    countedAzn,
    shareSaleAzn: sum((d) => d.amountAzn - d.countedAzn),
    valueAzn: sum((d) => d.valueAzn),
    accruedAzn: sum((d) => d.accruedAzn),
    dailyAzn: sum((d) => d.dailyAzn),
    pnlAzn: sum((d) => d.accruedAzn + d.receivedAzn),
    avgRate:
      countedAzn > 0 ? sum((d) => d.rate * d.countedAzn) / countedAzn : 0,
  };
}

// ---- Reading the "Depozitlər" tab ----
// A bank · B amount ₼ · C of it from share sales ₼ · D yearly rate · E opened
// on · F ends on · G last interest received · H value (the formula above) ·
// I completeness check. H and I are not read here.

/** Blank → null; anything but a number → NaN, which fails every check. */
function cellNumber(v: unknown): number | null {
  if (v == null || v === "") return null;
  return typeof v === "number" ? v : NaN;
}

function cellDate(v: unknown): string | null {
  const ms = parseSheetDateMs(v == null ? null : String(v));
  return ms == null ? null : new Date(ms).toISOString().slice(0, 10);
}

/** The tab's rows as deposits. A row with a missing or impossible cell is
 *  left out and named in `skipped`, never repaired (see lib/fundBonds.ts). */
export function parseFundDepositRows(
  rows: unknown[][],
  today: string,
): { lots: FundDeposit[]; skipped: string[] } {
  const lots: FundDeposit[] = [];
  const skipped: string[] = [];
  for (const row of rows) {
    const bank = String(row?.[0] ?? "").trim();
    if (!bank) continue;
    const amountAzn = cellNumber(row[1]);
    const shareSaleAzn = cellNumber(row[2]) ?? 0;
    const rate = cellNumber(row[3]) ?? 0;
    if (
      amountAzn == null ||
      !(amountAzn >= 0) ||
      !(shareSaleAzn >= 0) ||
      !(rate >= 0 && rate <= 0.5)
    ) {
      skipped.push(bank);
      continue;
    }
    const d = fundDeposit(
      {
        bank,
        amountAzn,
        shareSaleAzn,
        rate,
        startDate: cellDate(row[4]),
        maturityDate: cellDate(row[5]),
        lastInterestPaid: cellDate(row[6]),
      },
      today,
    );
    if (d.countedAzn > 0) lots.push(d);
  }
  return { lots, skipped };
}
