import { isPaymentPaid } from "@/lib/bankShared";
import { bakuDayIsoOf } from "@/lib/bankFlows";
import { isSameHolder } from "@/lib/bankFounder";
import { USD_TO_AZN, formatAzn, formatUnits, formatUsd } from "@/lib/portfolio";
import { parseSheetDateMs } from "@/lib/sheetDates";

// Əməliyyatlarım — ONE holder's own deals, from every place the app records
// them, folded into a single dated list:
//
//   • İRF shares: the Transactions sheet tab + the bazar's trades;
//   • İsmayılBank aktivləri: the Aktivlər tab (ETFs) + the Qızıl tab;
//   • bonds: buys, sells, coupons, principal;
//   • loans: the disbursement (daily-interest loans record it) and every
//     paid installment;
//   • daily interest and rewards, one row per month — a row per day would
//     bury the deals.
//
// Amounts are signed from the HOLDER's side: − is money they paid, + is money
// they received (lib/bankFlows is the bank's side of the same records).
//
// The input may carry other people's rows (the sheet tabs hold everyone, and
// an admin session reads every trade): this file is where they are dropped,
// so nothing here may be passed to the browser before buildMyHistory ran.
// Deposits and withdrawals are absent on purpose: the Sheet only holds each
// deposit's current balance, so no dated record of them exists.

export type HistoryGroup = "share" | "asset" | "bond" | "credit" | "earning";

export const HISTORY_GROUP_LABEL: Record<HistoryGroup, string> = {
  share: "Paylar",
  asset: "Aktivlər",
  bond: "İstiqrazlar",
  credit: "Kredit",
  earning: "Faiz və mükafat",
};

export type HistoryRow = {
  id: string;
  /** YYYY-MM-DD; null when the sheet's date cell can't be read. */
  date: string | null;
  group: HistoryGroup;
  /** Which picture the row wears: "irf", an ETF ticker, or a kind. */
  icon: string;
  title: string;
  detail: string;
  /** Signed from the holder's side; null when no price was recorded. */
  amountAzn: number | null;
  /** Matched but not yet confirmed by İsmayıl — left out of the totals. */
  pending?: boolean;
};

/** A row of public.trades or public.bond_trades. */
export type HistoryTrade = {
  id: string;
  buyerUserId: string | null;
  sellerUserId: string | null;
  buyerName: string;
  sellerName: string;
  units: number;
  price: number;
  /** "primary" = sold by the bank itself (bonds only). */
  kind: string;
  status: string;
  /** settled_at, or created_at while pending. */
  at: string;
  seriesName?: string;
};

export type HistoryDailyRow = {
  date: string;
  amountAzn: number;
  settled: boolean;
};

export type MyHistoryInput = {
  userId: string;
  holderName: string;
  shares: { holderName: string; date: string; units: number; price: number }[];
  trades: HistoryTrade[];
  assets: {
    holderName: string;
    date: string;
    symbol: string;
    units: number;
    priceUsd: number;
    paidAzn: number | null;
  }[];
  /** Ticker → display name ("SPY" → "S&P 500"). */
  assetLabels: Record<string, string>;
  gold: { holderName: string; date: string; title: string; count: number }[];
  bondTrades: HistoryTrade[];
  /** Already scoped to the user by the query. */
  bondPayments: {
    id: string;
    seriesName: string;
    kind: "coupon" | "principal";
    units: number;
    amountAzn: number;
    paidAt: string;
  }[];
  accounts: {
    name: string;
    paymentSchedule: {
      date: string;
      amountAzn: number | null;
      status: string | null;
      interestAzn?: number;
    }[];
    loanTerms?: {
      principalAzn: number;
      startDate: string;
      annualRatePct: number;
    } | null;
  }[];
  /** Already scoped to the user by the query. */
  interest: HistoryDailyRow[];
  rewards: HistoryDailyRow[];
};

const round2 = (n: number) => Math.round(n * 100) / 100;

function sheetDay(value: string): string | null {
  const ms = parseSheetDateMs(value);
  return ms == null ? null : new Date(ms).toISOString().slice(0, 10);
}

/** Which side of a trade the viewer is on. The login id decides; the name
 *  only where the row carries no id (the fund's own side of a bazar trade). */
function sideOf(t: HistoryTrade, userId: string, name: string): "buy" | "sell" | null {
  const mine = (id: string | null, who: string) =>
    id != null ? id === userId : isSameHolder(who, name);
  if (mine(t.buyerUserId, t.buyerName)) return "buy";
  // A primary sale's seller is the bank, booked under İsmayıl's name: the
  // money is the bank's, not a sale from his own holding.
  if (t.kind !== "primary" && mine(t.sellerUserId, t.sellerName)) return "sell";
  return null;
}

export function buildMyHistory(input: MyHistoryInput): HistoryRow[] {
  const { userId, holderName } = input;
  const isMine = (r: { holderName: string }) => isSameHolder(r.holderName, holderName);
  const rows: HistoryRow[] = [];

  input.shares.filter(isMine).forEach((t, i) => {
    const count = Math.abs(t.units);
    const free = t.price <= 0;
    rows.push({
      id: `share-${i}`,
      date: sheetDay(t.date),
      group: "share",
      icon: "irf",
      title: t.units < 0 ? "Pay satışı" : free ? "Pay əldə edildi" : "Pay alışı",
      detail: free
        ? `${formatUnits(count)} pay · ödənişsiz`
        : `${formatUnits(count)} pay × ${formatAzn(t.price)}`,
      amountAzn: free ? null : round2(-t.units * t.price),
    });
  });

  const live = (t: HistoryTrade) => t.status === "settled" || t.status === "pending";

  for (const t of input.trades.filter(live)) {
    const side = sideOf(t, userId, holderName);
    if (!side) continue;
    rows.push({
      id: `trade-${t.id}`,
      date: bakuDayIsoOf(t.at),
      group: "share",
      icon: "irf",
      title: side === "buy" ? "Pay alışı" : "Pay satışı",
      detail: `${formatUnits(t.units)} pay × ${formatAzn(t.price)} · Bazar`,
      amountAzn: round2((side === "buy" ? -1 : 1) * t.units * t.price),
      ...(t.status === "pending" ? { pending: true } : {}),
    });
  }

  input.assets.filter(isMine).forEach((t, i) => {
    const count = Math.abs(t.units);
    const sale = t.units < 0;
    const market = count * t.priceUsd * USD_TO_AZN;
    // A blank paid cell means "at the market price". An explicit 0 is a gift
    // on a buy; on a sale it says nothing about the proceeds.
    const recorded = t.paidAzn == null ? null : Math.abs(t.paidAzn);
    const amount = sale ? recorded || market : (recorded ?? market);
    const free = !sale && recorded === 0;
    const label = input.assetLabels[t.symbol];
    const name = label ? `${label} (${t.symbol})` : t.symbol;
    rows.push({
      id: `asset-${i}`,
      date: sheetDay(t.date),
      group: "asset",
      icon: t.symbol,
      title: `${name} ${sale ? "satışı" : free ? "əldə edildi" : "alışı"}`,
      detail: `${formatFraction(count)} ədəd × ${formatUsd(t.priceUsd)}${free ? " · ödənişsiz" : ""}`,
      amountAzn: free ? null : round2(sale ? amount : -amount),
    });
  });

  input.gold.filter(isMine).forEach((t, i) => {
    rows.push({
      id: `gold-${i}`,
      date: sheetDay(t.date),
      group: "asset",
      icon: "GLDM", // bullion wears the same gold bars as the gold ETF
      title: `${t.title} ${t.count < 0 ? "satışı" : "alışı"}`,
      detail: `${formatUnits(Math.abs(t.count))} ədəd · AzerGold`,
      amountAzn: null, // the Qızıl tab records no price
    });
  });

  for (const t of input.bondTrades.filter(live)) {
    const side = sideOf(t, userId, holderName);
    if (!side) continue;
    rows.push({
      id: `bond-${t.id}`,
      date: bakuDayIsoOf(t.at),
      group: "bond",
      icon: "bond",
      title: `${t.seriesName ?? "İstiqraz"} ${side === "buy" ? "alışı" : "satışı"}`,
      detail: `${formatUnits(t.units)} ədəd × ${formatAzn(t.price)}`,
      amountAzn: round2((side === "buy" ? -1 : 1) * t.units * t.price),
      ...(t.status === "pending" ? { pending: true } : {}),
    });
  }

  for (const p of input.bondPayments) {
    rows.push({
      id: `bondpay-${p.id}`,
      date: bakuDayIsoOf(p.paidAt),
      group: "bond",
      icon: "bond",
      title: `${p.seriesName} ${p.kind === "principal" ? "nominalı" : "kuponu"}`,
      detail: `${formatUnits(p.units)} ədəd üzrə`,
      amountAzn: round2(p.amountAzn),
    });
  }

  input.accounts
    .filter((a) => isSameHolder(a.name, holderName))
    .forEach((acc, a) => {
      if (acc.loanTerms) {
        rows.push({
          id: `loan-${a}`,
          date: sheetDay(acc.loanTerms.startDate),
          group: "credit",
          icon: "credit",
          title: "Kredit alındı",
          detail: `illik ${formatUnits(acc.loanTerms.annualRatePct)}%`,
          amountAzn: round2(acc.loanTerms.principalAzn),
        });
      }
      acc.paymentSchedule.forEach((p, i) => {
        if (p.amountAzn == null || p.amountAzn <= 0 || !isPaymentPaid(p.status)) return;
        rows.push({
          id: `credit-${a}-${i}`,
          date: sheetDay(p.date),
          group: "credit",
          icon: "credit",
          title: "Kredit ödənişi",
          detail:
            p.interestAzn != null
              ? `faiz payı ${formatAzn(p.interestAzn)}`
              : "ödəniş cədvəli üzrə",
          amountAzn: round2(-p.amountAzn),
        });
      });
    });

  rows.push(...monthly(input.interest, "interest", "Günlük faiz"));
  rows.push(...monthly(input.rewards, "reward", "Günlük mükafat"));

  // Newest first; unreadable dates last. The sort is stable, so deals of one
  // day keep the order above.
  return rows.sort((a, b) => {
    if (a.date === b.date) return 0;
    if (a.date == null) return 1;
    if (b.date == null) return -1;
    return a.date < b.date ? 1 : -1;
  });
}

/** One row per calendar month, dated on the month's last recorded day. */
function monthly(
  days: HistoryDailyRow[],
  prefix: "interest" | "reward",
  title: string,
): HistoryRow[] {
  const months = new Map<string, { last: string; n: number; sum: number; open: number }>();
  for (const d of days) {
    const key = d.date.slice(0, 7);
    const m = months.get(key) ?? { last: d.date, n: 0, sum: 0, open: 0 };
    if (d.date > m.last) m.last = d.date;
    m.n += 1;
    m.sum += d.amountAzn;
    if (!d.settled) m.open += d.amountAzn;
    months.set(key, m);
  }
  return [...months].map(([key, m]) => ({
    id: `${prefix}-${key}`,
    date: m.last,
    group: "earning" as const,
    icon: prefix,
    title,
    detail:
      m.open <= 0
        ? `${m.n} gün · depozitə köçürülüb`
        : `${m.n} gün · ${formatAzn(m.open)} hələ köçürülməyib`,
    amountAzn: round2(m.sum),
  }));
}

/** A payment that comes back on a schedule: the next one of each kind. */
export type UpcomingRow = {
  id: string;
  icon: "bond" | "credit";
  title: string;
  /** How often, or how much is left: "Hər ay", "5 qalıb". */
  rhythm: string;
  /** YYYY-MM-DD of the next payment. */
  date: string;
  /** Signed from the holder's side, like HistoryRow. */
  amountAzn: number;
};

/** The next installment of the holder's loan and the next coupon of every
 *  bond they hold, soonest first. */
export function buildUpcoming(input: {
  holderName: string;
  accounts: MyHistoryInput["accounts"];
  /** The holder's own active bonds. */
  bonds: {
    seriesId: string;
    name: string;
    periodMonths: number;
    nextCouponDate: string | null;
    couponAzn: number;
  }[];
}): UpcomingRow[] {
  const rows: UpcomingRow[] = [];
  input.accounts
    .filter((a) => isSameHolder(a.name, input.holderName))
    .forEach((acc, a) => {
      const open = acc.paymentSchedule
        .filter((p) => p.amountAzn != null && p.amountAzn > 0 && !isPaymentPaid(p.status))
        .map((p) => ({ date: sheetDay(p.date), amountAzn: p.amountAzn as number }))
        .filter((p): p is { date: string; amountAzn: number } => p.date != null)
        .sort((x, y) => (x.date < y.date ? -1 : 1));
      if (open.length === 0) return;
      rows.push({
        id: `next-credit-${a}`,
        icon: "credit",
        title: "Kredit ödənişi",
        rhythm: `${open.length} qalıb`,
        date: open[0].date,
        amountAzn: round2(-open[0].amountAzn),
      });
    });
  for (const b of input.bonds) {
    if (!b.nextCouponDate) continue;
    rows.push({
      id: `next-coupon-${b.seriesId}`,
      icon: "bond",
      title: `${b.name} kuponu`,
      rhythm: b.periodMonths === 1 ? "Hər ay" : `${b.periodMonths} aydan bir`,
      date: b.nextCouponDate,
      amountAzn: b.couponAzn,
    });
  }
  return rows.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
}

/** ETF fractions run to five decimals ("0,00031"), one more than pays. */
function formatFraction(n: number): string {
  const text = n.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  return text.replace(".", ",");
}

/** What left and what reached the holder over `rows`, pending ones aside. */
export function sumHistory(rows: HistoryRow[]): { paidAzn: number; receivedAzn: number } {
  let paid = 0;
  let received = 0;
  for (const r of rows) {
    if (r.pending || r.amountAzn == null) continue;
    if (r.amountAzn < 0) paid -= r.amountAzn;
    else received += r.amountAzn;
  }
  return { paidAzn: round2(paid), receivedAzn: round2(received) };
}
