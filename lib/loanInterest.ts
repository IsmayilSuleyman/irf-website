import { isPaymentPaid } from "@/lib/bankShared";
import { parseSheetDateMs } from "@/lib/sheetDates";

// Günlük faizli kredit — İsmayılBank loans whose interest is counted DAILY
// on the REMAINING PRINCIPAL, so paying early shrinks the interest.
//
// Before this, a loan's interest was baked into the Sheet's installment
// amounts the day the schedule was written: an 800 ₼ loan became
// 3 × 275,04 ₼ and stayed 825,12 ₼ no matter when the money came back.
// Now a Sheet row opts in by filling three cells (principal, start date,
// annual rate) and everything else is derived here from the schedule's
// PAID rows, which record the real payment day and amount:
//
//   • between two events the remaining principal earns
//     principal × rate / 365 per calendar day (simple interest, never
//     compounded — unpaid interest waits on the side, it doesn't earn);
//   • a payment covers the interest owed so far first, the rest reduces
//     the principal;
//   • the UNPAID rows keep their due dates but get new, equal amounts that
//     clear the loan exactly on the last date (reduce the payment, keep the
//     term). An overdue row is priced as if paid today, so its amount grows
//     by one day of interest each day it stays late.
//
// Money is held in qəpik precision: each period's interest is rounded to
// 0,01 ₼ when it is booked, so every payment's principal/interest split
// adds up to the payment exactly. Pure and client-safe (CreditPanel also
// renders inside a client component).

const MS_DAY = 86_400_000;
const BAKU_OFFSET_MS = 4 * 3_600_000; // fixed UTC+4, no DST

export type DailyLoanTerms = {
  /** The amount actually handed over on the start date. */
  principalAzn: number;
  /** Disbursement day, YYYY-MM-DD (any format parseSheetDateMs reads). */
  startDate: string;
  /** Nominal annual rate in percent; the daily rate is this / 365. */
  annualRatePct: number;
};

/** Schedule row as the Sheet hands it over (mirrors BankPaymentScheduleItem). */
export type LoanScheduleInput = {
  amountAzn: number | null;
  date: string;
  label: string | null;
  status: string | null;
};

/** A schedule row after the engine ran: amount split into its two parts. */
export type LoanScheduleRow = LoanScheduleInput & {
  /** The part of the payment that reduced the principal. */
  principalAzn: number;
  /** The part of the payment that paid interest. */
  interestAzn: number;
  /** true for an unpaid row whose amount the engine computed. */
  projected: boolean;
};

export type DailyLoanState = {
  terms: DailyLoanTerms;
  /** Principal still out after every recorded payment. */
  principalRemainingAzn: number;
  /** Interest owed as of today and not yet paid. */
  accruedInterestAzn: number;
  /** What it takes to close the loan today: principal + accrued interest. */
  payoffTodayAzn: number;
  /** What one more day adds at the current principal. */
  dailyInterestAzn: number;
  principalPaidAzn: number;
  interestPaidAzn: number;
  /** Interest inside the projected (unpaid) installments. */
  projectedInterestAzn: number;
  /** Paid + projected — the loan's total interest if the plan is kept. */
  totalInterestAzn: number;
  /** Money paid beyond what the loan ever owed (0 normally). */
  overpaidAzn: number;
  /** Every row in date order: paid ones split, unpaid ones re-priced. */
  schedule: LoanScheduleRow[];
  /** Today, Baku, YYYY-MM-DD — the day the figures are valid for. */
  asOf: string;
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Baku calendar day of an instant, as UTC-midnight ms. */
function bakuDayMs(now: Date): number {
  return Math.floor((now.getTime() + BAKU_OFFSET_MS) / MS_DAY) * MS_DAY;
}

function isoOfMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Calendar-day ms of a Sheet date (time of day dropped), or null. */
function dayMs(value: string): number | null {
  const ms = parseSheetDateMs(value);
  return ms == null ? null : Math.floor(ms / MS_DAY) * MS_DAY;
}

function daysBetween(fromMs: number, toMs: number): number {
  return Math.max(0, Math.round((toMs - fromMs) / MS_DAY));
}

/** Simple interest for `days` days, rounded to the qəpik. */
function interestFor(principal: number, ratePct: number, days: number): number {
  if (principal <= 0 || ratePct <= 0 || days <= 0) return 0;
  return round2((principal * ratePct * days) / 36_500);
}

/**
 * Terms from the three Sheet cells, or null when the row hasn't opted in.
 * All three are required — a blank rate must NOT silently mean 0 %, so an
 * explicit "0%" is the only way to get an interest-free daily loan.
 */
export function parseDailyLoanTerms(
  principalAzn: number | null,
  startDate: string | null,
  annualRatePct: number | null,
): DailyLoanTerms | null {
  if (principalAzn == null || !Number.isFinite(principalAzn) || principalAzn <= 0) {
    return null;
  }
  if (!startDate || dayMs(startDate) == null) return null;
  if (annualRatePct == null || !Number.isFinite(annualRatePct) || annualRatePct < 0) {
    return null;
  }
  return { principalAzn: round2(principalAzn), startDate: startDate.trim(), annualRatePct };
}

/**
 * The equal installment that clears `principal` (plus `carriedInterest`
 * already owed) over the given period lengths, before rounding. With
 * f_k = 1 + r·t_k the balance after payment k is B_k = B_{k-1}·f_k − X
 * (the carried interest joins in period 1 without earning), so B_n = 0
 * solves to X = (B_0·f_1 + I_0)·Π_{k≥2} f_k / Σ_j Π_{k>j} f_k.
 */
function levelInstallment(
  principal: number,
  carriedInterest: number,
  ratePct: number,
  periods: number[],
): number {
  const r = ratePct / 36_500;
  const f = periods.map((t) => 1 + r * t);
  let numerator = principal * f[0] + carriedInterest;
  for (let k = 1; k < f.length; k += 1) numerator *= f[k];
  let denominator = 0;
  let tail = 1;
  for (let j = f.length - 1; j >= 0; j -= 1) {
    denominator += tail;
    tail *= f[j];
  }
  return numerator / denominator;
}

/**
 * Run the loan from its start date through every PAID row, value it for
 * today, and re-price the UNPAID rows. Rows whose date can't be parsed are
 * dropped from the math (they'd have no place on the timeline).
 */
export function computeDailyLoan(
  terms: DailyLoanTerms,
  schedule: LoanScheduleInput[],
  now = new Date(),
): DailyLoanState {
  const rate = terms.annualRatePct;
  const startMs = dayMs(terms.startDate) ?? bakuDayMs(now);
  const todayMs = bakuDayMs(now);

  const dated = schedule
    .map((item, index) => ({ item, index, ms: dayMs(item.date) }))
    .filter((r): r is { item: LoanScheduleInput; index: number; ms: number } => r.ms != null)
    // Date order, Sheet order breaking ties (two payments on one day).
    .sort((a, b) => a.ms - b.ms || a.index - b.index);
  const paid = dated.filter((r) => isPaymentPaid(r.item.status));
  const unpaid = dated.filter((r) => !isPaymentPaid(r.item.status));

  // --- 1. Replay the real payments. ---
  let principal = terms.principalAzn;
  let interestDue = 0;
  let cursor = startMs;
  let principalPaid = 0;
  let interestPaid = 0;
  let overpaid = 0;
  const rows: { ms: number; index: number; row: LoanScheduleRow }[] = [];

  for (const { item, index, ms } of paid) {
    const amount = Math.max(0, item.amountAzn ?? 0);
    if (ms > cursor) {
      interestDue = round2(interestDue + interestFor(principal, rate, daysBetween(cursor, ms)));
      cursor = ms;
    }
    const toInterest = round2(Math.min(amount, interestDue));
    interestDue = round2(interestDue - toInterest);
    let toPrincipal = round2(amount - toInterest);
    if (toPrincipal > principal) {
      overpaid = round2(overpaid + toPrincipal - principal);
      toPrincipal = principal;
    }
    principal = round2(principal - toPrincipal);
    principalPaid = round2(principalPaid + toPrincipal);
    interestPaid = round2(interestPaid + toInterest);
    rows.push({
      ms,
      index,
      row: { ...item, principalAzn: toPrincipal, interestAzn: toInterest, projected: false },
    });
  }

  // --- 2. Value it for today. ---
  const accruedToday = round2(
    interestDue + interestFor(principal, rate, daysBetween(cursor, todayMs)),
  );
  const payoffToday = round2(principal + accruedToday);
  const dailyInterest = round2((principal * rate) / 36_500);

  // --- 3. Re-price the unpaid rows. A cleared loan keeps no future rows:
  // a leftover "Planlaşdırılır" row would otherwise fire 0 ₼ reminders. ---
  let projectedInterest = 0;
  if (payoffToday > 0 && unpaid.length > 0) {
    // An overdue row is priced as if paid today; none before the last payment.
    const dueMs = unpaid.map((r) => Math.max(r.ms, todayMs, cursor));
    const periods = dueMs.map((ms, i) => daysBetween(i === 0 ? cursor : dueMs[i - 1], ms));
    const level = round2(levelInstallment(principal, interestDue, rate, periods));

    let p = principal;
    let owed = interestDue;
    unpaid.forEach((r, i) => {
      owed = round2(owed + interestFor(p, rate, periods[i]));
      const last = i === unpaid.length - 1;
      // The last row absorbs the qəpik drift so the loan lands on exactly 0.
      const amount = last ? round2(p + owed) : Math.min(level, round2(p + owed));
      const toInterest = round2(Math.min(amount, owed));
      const toPrincipal = round2(amount - toInterest);
      owed = round2(owed - toInterest);
      p = round2(p - toPrincipal);
      projectedInterest = round2(projectedInterest + toInterest);
      rows.push({
        ms: r.ms,
        index: r.index,
        row: {
          ...r.item,
          amountAzn: amount,
          principalAzn: toPrincipal,
          interestAzn: toInterest,
          projected: true,
        },
      });
    });
  }

  return {
    terms,
    principalRemainingAzn: principal,
    accruedInterestAzn: accruedToday,
    payoffTodayAzn: payoffToday,
    dailyInterestAzn: dailyInterest,
    principalPaidAzn: principalPaid,
    interestPaidAzn: interestPaid,
    projectedInterestAzn: projectedInterest,
    totalInterestAzn: round2(interestPaid + projectedInterest),
    overpaidAzn: overpaid,
    // Back in date order for the timeline (an overdue unpaid row can sit
    // before a later paid one).
    schedule: rows.sort((a, b) => a.ms - b.ms || a.index - b.index).map((r) => r.row),
    asOf: isoOfMs(todayMs),
  };
}

/** The account fields the loan engine reads and rewrites. */
type LoanAccountShape = {
  depositedAzn: number;
  netAzn: number;
  outstandingLoanAzn: number;
  monthlyPaymentAzn: number | null;
  nextPaymentDate: string | null;
  paymentSchedule: LoanScheduleInput[];
  loanTerms?: DailyLoanTerms | null;
  dailyLoan?: DailyLoanState | null;
};

/**
 * Swap a daily-interest loan's Sheet figures for the derived ones. Rows
 * without terms come back untouched, so legacy loans keep their
 * hand-written schedule. Returns a NEW object — the cached account list
 * is shared across requests.
 *
 * Afterwards outstandingLoanAzn is "what closes the loan today", the
 * unpaid schedule amounts are the re-priced installments, and the monthly
 * payment / next date follow the first of them. Every consumer — the
 * borrower's panel, reminders, debt notices, bank-wide totals, liquidity
 * projection — reads those fields, so they all switch at once.
 */
export function withDailyLoanInterest<A extends LoanAccountShape>(
  account: A,
  now = new Date(),
): A {
  if (!account.loanTerms) return account;
  const state = computeDailyLoan(account.loanTerms, account.paymentSchedule, now);
  const next = state.schedule.find((r) => r.projected) ?? null;
  return {
    ...account,
    outstandingLoanAzn: state.payoffTodayAzn,
    netAzn: round2(account.depositedAzn - state.payoffTodayAzn),
    paymentSchedule: state.schedule,
    monthlyPaymentAzn: next?.amountAzn ?? null,
    nextPaymentDate: next?.date ?? null,
    dailyLoan: state,
  };
}

/**
 * The loan's PRINCIPAL still out — what the bank's cash ledger counts.
 * Daily-interest loans exclude the accrued interest (an accrual, not cash
 * lent — the same way deposit interest sits apart from the deposit), so
 * the nightly snapshot doesn't read each day's interest as a new loan.
 * Legacy loans have no split and fall back to the Sheet figure.
 */
export function loanPrincipalOf(account: {
  outstandingLoanAzn: number;
  dailyLoan?: DailyLoanState | null;
}): number {
  return account.dailyLoan ? account.dailyLoan.principalRemainingAzn : account.outstandingLoanAzn;
}
