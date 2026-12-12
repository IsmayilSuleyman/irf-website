// What İsmayılBank owes its bondholders and when: every scheduled coupon and
// nominal (principal) payment that has not been recorded yet, with the
// per-holder split. Pure — no database, no clock of its own — so the
// settings page can show the list from three plain table reads, and tests
// can pin the rules.
//
// The database has the same rules twice: record_bond_payment (what gets
// written when İsmayıl records a payment) and bond_payment_reminders_due
// (what the daily reminder announces). This file mirrors both, so the list
// on screen, the reminder in the bell and the rows a click records always
// name the same people and the same amounts:
//   · coupons fall on issue_date + n × period months (Postgres month
//     arithmetic: a day the target month lacks clamps to its last day),
//     up to the maturity date; the nominal falls on the maturity date;
//   · a date is DONE once any payment row exists for it — recording writes
//     a date for all holders at once;
//   · dates before the series' first settled trade owe nothing (nobody held);
//   · a holder is a buyer of a settled trade, keyed by the folded name
//     (public.norm), holding settled buys minus settled p2p sales;
//   · amounts are rounded once per holder, exactly like the SQL.

export type DueSeries = {
  id: string;
  name: string;
  face_value_azn: number;
  coupon_rate_pct: number;
  coupon_period_months: number;
  /** YYYY-MM-DD */
  issue_date: string;
  /** YYYY-MM-DD */
  maturity_date: string;
  status: "active" | "matured" | "cancelled";
};

/** A SETTLED bond trade (pending and cancelled ones are not holdings). */
export type DueTrade = {
  series_id: string;
  buyer_name: string;
  seller_name: string;
  units: number;
  counterparty_kind: "p2p" | "primary";
  created_at: string;
  settled_at: string | null;
};

export type RecordedPayment = {
  series_id: string;
  payment_kind: "coupon" | "principal";
  /** YYYY-MM-DD */
  due_date: string;
};

export type OwedRow = { holder: string; units: number; amountAzn: number };

export type BondPaymentDue = {
  seriesId: string;
  seriesName: string;
  kind: "coupon" | "principal";
  /** YYYY-MM-DD */
  dueDate: string;
  /** Calendar days from today to the due date; negative once overdue. */
  daysLeft: number;
  stage: "soon" | "today" | "late";
  holders: number;
  totalAzn: number;
  /** Who to pay, biggest amount first. */
  owed: OwedRow[];
};

/** The reminder opens this many days before a payment falls due. */
export const REMINDER_WINDOW_DAYS = 7;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Same folding as public.norm() in the database (and normalizeHolderName in
 *  lib/creditOffers, which is server-only): trim → İ/I/ı → i → collapse
 *  whitespace → lower. NOT az-AZ lowercasing, which maps I → ı. */
export const foldHolderName = (s: string) =>
  s.trim().replace(/[İIı]/g, "i").replace(/\s+/g, " ").toLowerCase();

/**
 * Postgres `date + make_interval(months => n)`: the same day n months on,
 * clamped to the target month's last day (31 Jan + 1 month = 28 Feb).
 */
export function addMonthsIso(iso: string, months: number): string | null {
  const m = ISO_DATE.exec(iso);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const target = new Date(Date.UTC(y, mo + months, 1));
  const daysInMonth = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return new Date(
    Date.UTC(
      target.getUTCFullYear(),
      target.getUTCMonth(),
      Math.min(d, daysInMonth),
    ),
  )
    .toISOString()
    .slice(0, 10);
}

/** Every coupon date of a series, oldest first (the dates the database accepts). */
export function couponSchedule(
  s: Pick<DueSeries, "issue_date" | "maturity_date" | "coupon_period_months">,
): string[] {
  const dates: string[] = [];
  if (!(s.coupon_period_months > 0)) return dates;
  for (let n = 1; n <= 240; n += 1) {
    const d = addMonthsIso(s.issue_date, n * s.coupon_period_months);
    if (!d || d > s.maturity_date) break;
    dates.push(d);
  }
  return dates;
}

/** Today's calendar date in Baku (fixed UTC+4, no daylight saving). */
export function bakuToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 4 * 3_600_000).toISOString().slice(0, 10);
}

/** The Baku calendar date of a timestamp, or null when it does not parse. */
export function bakuDateOf(timestamp: string): string | null {
  const ms = new Date(timestamp).getTime();
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + 4 * 3_600_000).toISOString().slice(0, 10);
}

/** Whole calendar days from one YYYY-MM-DD to another (negative if earlier). */
export function daysBetween(fromIso: string, toIso: string): number | null {
  const a = ISO_DATE.exec(fromIso);
  const b = ISO_DATE.exec(toIso);
  if (!a || !b) return null;
  const from = Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]));
  const to = Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3]));
  return Math.round((to - from) / 86_400_000);
}

// ---------------------------------------------------------------------------
// Amounts. The SQL is
//   round(units * face * (rate / 100.0) * (period / 12.0), 2)
// in Postgres numeric. Everything there is exact except `period / 12.0`,
// which numeric division rounds to 20 decimals (16 once period > 12): 1/12
// becomes 0.08333333333333333333, a hair UNDER a twelfth. So a coupon that
// is exactly half a qəpik on paper (1 bond × 25 ₼ × 6% / 12 = 0,125 ₼) is
// recorded as 0,12, not 0,13. Plain float maths gets such cases wrong in
// either direction; integers reproduce the database to the qəpik.
// ---------------------------------------------------------------------------

const big = (n: number) => BigInt(Math.round(n));

/** n / d rounded half away from zero, for non-negative n and positive d. */
function divRound(n: bigint, d: bigint): bigint {
  const q = n / d;
  const r = n - q * d;
  return r * 2n >= d ? q + 1n : q;
}

/** What `units` bonds of a series are paid on one coupon date / at maturity. */
export function paymentAmountAzn(
  series: Pick<
    DueSeries,
    "face_value_azn" | "coupon_rate_pct" | "coupon_period_months"
  >,
  kind: "coupon" | "principal",
  units: number,
): number {
  if (!(units > 0) || !(series.face_value_azn > 0)) return 0;
  const u = big(units);
  // Four decimals of face value and rate are carried exactly.
  const face = big(series.face_value_azn * 10_000);
  if (kind === "principal") {
    // qəpik = units × face × 100; face carries four extra decimals.
    return Number(divRound(u * face, 100n)) / 100;
  }
  if (!(series.coupon_rate_pct > 0) || !(series.coupon_period_months > 0)) {
    return 0;
  }
  const rate = big(series.coupon_rate_pct * 10_000);
  const period = big(series.coupon_period_months);
  // period / 12.0 at the scale Postgres picks for it.
  const scale = 10n ** (series.coupon_period_months <= 12 ? 20n : 16n);
  const fraction = divRound(period * scale, 12n);
  // qəpik = units × face × rate/100 × fraction × 100, with face and rate
  // each carrying four extra decimals.
  const cents = divRound(u * face * rate * fraction, 100_000_000n * scale);
  return Number(cents) / 100;
}

/** Current holders of a series with their units (settled buys − p2p sales). */
export function bondHolders(
  seriesId: string,
  trades: DueTrade[],
): { holder: string; units: number }[] {
  const byKey = new Map<
    string,
    { holder: string; latest: number; bought: number }
  >();
  const sold = new Map<string, number>();

  for (const t of trades) {
    if (t.series_id !== seriesId) continue;
    const units = Number(t.units);
    if (!Number.isFinite(units)) continue;

    const buyer = foldHolderName(t.buyer_name ?? "");
    const at = new Date(t.created_at).getTime();
    const seen = byKey.get(buyer);
    if (!seen) {
      byKey.set(buyer, {
        holder: t.buyer_name,
        latest: Number.isFinite(at) ? at : 0,
        bought: units,
      });
    } else {
      seen.bought += units;
      // The spelling shown is the one on the holder's most recent purchase.
      if (Number.isFinite(at) && at > seen.latest) {
        seen.latest = at;
        seen.holder = t.buyer_name;
      }
    }

    // The bank is the seller of a primary trade — only p2p sales reduce a
    // holder's position.
    if (t.counterparty_kind === "p2p") {
      const seller = foldHolderName(t.seller_name ?? "");
      sold.set(seller, (sold.get(seller) ?? 0) + units);
    }
  }

  const holders: { holder: string; units: number }[] = [];
  for (const [key, h] of byKey) {
    const units = Math.round(h.bought) - Math.round(sold.get(key) ?? 0);
    if (units > 0) holders.push({ holder: h.holder, units });
  }
  return holders;
}

type Input = {
  series: DueSeries[];
  /** Settled trades only. */
  trades: DueTrade[];
  payments: RecordedPayment[];
  /** Today's date in Baku, YYYY-MM-DD. */
  today: string;
};

/**
 * Every scheduled payment that is still unrecorded and owes something,
 * oldest first — overdue ones included, however old, and the whole future
 * schedule too. Callers cut it to the window they need.
 */
export function openBondPayments({
  series,
  trades,
  payments,
  today,
}: Input): BondPaymentDue[] {
  const recorded = new Set(
    payments.map((p) => `${p.series_id}|${p.payment_kind}|${p.due_date}`),
  );
  const out: BondPaymentDue[] = [];

  for (const s of series) {
    if (s.status !== "active" && s.status !== "matured") continue;

    // Nothing is owed for dates before the series had its first holder.
    let firstHeld: string | null = null;
    for (const t of trades) {
      if (t.series_id !== s.id) continue;
      const day = bakuDateOf(t.settled_at ?? t.created_at);
      if (day && (firstHeld == null || day < firstHeld)) firstHeld = day;
    }
    if (firstHeld == null) continue;

    const dates: { kind: "coupon" | "principal"; dueDate: string }[] = [];
    if (s.coupon_rate_pct > 0) {
      for (const d of couponSchedule(s)) dates.push({ kind: "coupon", dueDate: d });
    }
    // A matured series' nominal is recorded by definition; a last coupon
    // left unrecorded past maturity is still owed.
    if (s.status === "active") {
      dates.push({ kind: "principal", dueDate: s.maturity_date });
    }

    const holders = bondHolders(s.id, trades);
    if (holders.length === 0) continue;

    for (const { kind, dueDate } of dates) {
      if (dueDate > s.maturity_date || dueDate < firstHeld) continue;
      if (recorded.has(`${s.id}|${kind}|${dueDate}`)) continue;
      const daysLeft = daysBetween(today, dueDate);
      if (daysLeft == null) continue;

      const owed = holders
        .map((h) => ({
          holder: h.holder,
          units: h.units,
          amountAzn: paymentAmountAzn(s, kind, h.units),
        }))
        .sort(
          (a, b) =>
            b.amountAzn - a.amountAzn ||
            (a.holder < b.holder ? -1 : a.holder > b.holder ? 1 : 0),
        );
      const totalCents = owed.reduce(
        (sum, o) => sum + Math.round(o.amountAzn * 100),
        0,
      );
      if (totalCents <= 0) continue;

      out.push({
        seriesId: s.id,
        seriesName: s.name,
        kind,
        dueDate,
        daysLeft,
        stage: daysLeft > 0 ? "soon" : daysLeft === 0 ? "today" : "late",
        holders: owed.length,
        totalAzn: totalCents / 100,
        owed,
      });
    }
  }

  return out.sort(
    (a, b) =>
      (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0) ||
      (a.seriesName < b.seriesName ? -1 : a.seriesName > b.seriesName ? 1 : 0) ||
      (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0),
  );
}

/** Payments to make now: overdue, due today, or due within the window. */
export function bondPaymentsDue(
  input: Input,
  windowDays: number = REMINDER_WINDOW_DAYS,
): BondPaymentDue[] {
  return openBondPayments(input).filter((p) => p.daysLeft <= windowDays);
}

/** The next payment of each series that is still beyond the window. */
export function nextBondPayments(
  input: Input,
  windowDays: number = REMINDER_WINDOW_DAYS,
): BondPaymentDue[] {
  // Oldest first, so the first date met for a series is its next one. A
  // series' last coupon and its nominal share the maturity date — both are
  // kept, they are paid together.
  const nextDate = new Map<string, string>();
  const next: BondPaymentDue[] = [];
  for (const p of openBondPayments(input)) {
    if (p.daysLeft <= windowDays) continue;
    const date = nextDate.get(p.seriesId);
    if (date == null) nextDate.set(p.seriesId, p.dueDate);
    else if (date !== p.dueDate) continue;
    next.push(p);
  }
  return next;
}

// ---------------------------------------------------------------------------
// The two small lists beside the due payments on the settings card.
// ---------------------------------------------------------------------------

/** A series a payment can still be recorded for, with its coupon calendar. */
export type RecordableSeries = {
  id: string;
  name: string;
  /** 'matured' once the nominal has been recorded. */
  status: "active" | "matured";
  /** YYYY-MM-DD */
  maturityDate: string;
  /** Every coupon date of the series, oldest first. */
  schedule: string[];
  /** The coupon dates already recorded, oldest first. */
  recordedCoupons: string[];
};

/** Every series that is not cancelled, in the order given. */
export function recordableSeries(
  series: DueSeries[],
  payments: RecordedPayment[],
): RecordableSeries[] {
  const out: RecordableSeries[] = [];
  for (const s of series) {
    if (s.status !== "active" && s.status !== "matured") continue;
    const recorded = new Set<string>();
    for (const p of payments) {
      if (p.series_id === s.id && p.payment_kind === "coupon") {
        recorded.add(p.due_date);
      }
    }
    out.push({
      id: s.id,
      name: s.name,
      status: s.status,
      maturityDate: s.maturity_date,
      schedule: couponSchedule(s),
      recordedCoupons: [...recorded].sort(),
    });
  }
  return out;
}

/** One recorded payment date: all its holders' rows added up. */
export type RecentPayment = {
  seriesName: string;
  kind: "coupon" | "principal";
  /** YYYY-MM-DD */
  dueDate: string;
  holders: number;
  totalAzn: number;
};

/**
 * The payments recorded last, newest RECORD first (not newest due date: an
 * old coupon recorded today belongs at the top, where the click that
 * recorded it can be seen to have landed). One line per series/kind/date.
 */
export function recentPayments(
  series: Pick<DueSeries, "id" | "name">[],
  payments: (RecordedPayment & { amount_azn: number; paid_at: string })[],
  limit = 6,
): RecentPayment[] {
  const names = new Map(series.map((s) => [s.id, s.name]));
  const groups = new Map<
    string,
    { row: RecentPayment; cents: number; paidAt: number }
  >();

  for (const p of payments) {
    const key = `${p.series_id}|${p.payment_kind}|${p.due_date}`;
    const at = new Date(p.paid_at).getTime();
    const paidAt = Number.isFinite(at) ? at : 0;
    const g = groups.get(key);
    if (!g) {
      groups.set(key, {
        row: {
          seriesName: names.get(p.series_id) ?? "—",
          kind: p.payment_kind,
          dueDate: p.due_date,
          holders: 1,
          totalAzn: 0,
        },
        cents: Math.round(p.amount_azn * 100),
        paidAt,
      });
    } else {
      g.row.holders += 1;
      g.cents += Math.round(p.amount_azn * 100);
      if (paidAt > g.paidAt) g.paidAt = paidAt;
    }
  }

  return [...groups.values()]
    .sort(
      (a, b) =>
        b.paidAt - a.paidAt ||
        (a.row.dueDate < b.row.dueDate ? 1 : a.row.dueDate > b.row.dueDate ? -1 : 0) ||
        (a.row.seriesName < b.row.seriesName ? -1 : a.row.seriesName > b.row.seriesName ? 1 : 0),
    )
    .slice(0, limit)
    .map((g) => ({ ...g.row, totalAzn: g.cents / 100 }));
}
