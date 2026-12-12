import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { FUND_PRINCIPAL_NAME } from "@/lib/holdings";
import type { FlowBondPayment, FlowBondTrade } from "@/lib/bankFlows";
import type { DueSeries, DueTrade } from "@/lib/bondPaymentsDue";

// İsmayılBank bonds (istiqraz): server data layer for /bonds, modeled on
// lib/market.ts. All reads run under the user's session so RLS scopes
// orders/trades/payments correctly (participants see their own; İsmayıl
// sees everything).

const norm = (s: string) =>
  s.trim().toLocaleLowerCase("az-AZ").replace(/\s+/g, " ");

/**
 * One coupon payment for `units` bonds of a series, in AZN.
 *
 * Mirrors the payment RPC exactly (bond_payment_hardening.sql):
 *   round(units * face_value * rate/100 * period_months/12, 2)
 * — the rounding happens ONCE on the total, not per bond. That matters for
 * anything shown to a holder: 5 bonds of a 20% / 25 ₼ / monthly series pay
 * 2,08 ₼ together, while five separately-rounded coupons would suggest 2,10.
 * Always derive the total with this function rather than multiplying a
 * rounded per-bond figure.
 */
export function couponAmountAzn(
  series: Pick<
    BondSeries,
    "face_value_azn" | "coupon_rate_pct" | "coupon_period_months"
  >,
  units: number,
): number {
  const raw =
    units *
    series.face_value_azn *
    (series.coupon_rate_pct / 100) *
    (series.coupon_period_months / 12);
  return Math.round(raw * 100) / 100;
}

export type BondSeries = {
  id: string;
  name: string;
  face_value_azn: number;
  coupon_rate_pct: number;
  coupon_period_months: number;
  issue_price_azn: number;
  total_units: number;
  issue_date: string;
  maturity_date: string;
  status: "active" | "matured" | "cancelled";
  primary_sold: number;
  primary_available: number;
  next_coupon_date: string | null;
  best_bid: number | null;
  best_ask: number | null;
  my_units: number;
  my_available: number;
};

export type BondBookLevel = {
  side: "buy" | "sell";
  price: number;
  units: number;
  holderName: string;
};

export type BondOrderRow = {
  id: string;
  series_id: string;
  user_id: string;
  side: "buy" | "sell";
  units: number;
  remaining_units: number;
  price: number;
  status: "open" | "partial" | "filled" | "cancelled";
  created_at: string;
};

export type BondTradeRow = {
  id: string;
  series_id: string;
  buyer_user_id: string | null;
  seller_user_id: string | null;
  buyer_name: string;
  seller_name: string;
  units: number;
  price: number;
  counterparty_kind: "p2p" | "primary";
  status: "pending" | "settled" | "cancelled";
  created_at: string;
  settled_at: string | null;
};

export type BondPaymentRow = {
  id: string;
  series_id: string;
  payment_kind: "coupon" | "principal";
  due_date: string;
  holder_name: string;
  units: number;
  amount_azn: number;
  paid_at: string;
};

export type BondMarketData = {
  user: User;
  holderName: string | null;
  isAdmin: boolean;
  series: BondSeries[];
  /** seriesId -> live order book (active series only). */
  books: Record<string, BondBookLevel[]>;
  myOrders: BondOrderRow[];
  myTrades: BondTradeRow[];
  /** Coupon/principal payments visible to the caller (own; admin sees all). */
  payments: BondPaymentRow[];
  adminPending: BondTradeRow[];
};

function displayName(meta: Record<string, unknown> | undefined): string | null {
  if (!meta) return null;
  return (
    (meta.full_name as string) ||
    (meta.name as string) ||
    (meta.display_name as string) ||
    null
  );
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const numOrNull = (v: unknown) => (v == null ? null : num(v));

function parseSeries(raw: unknown): BondSeries[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((s: Record<string, unknown>) => ({
    id: String(s.id ?? ""),
    name: String(s.name ?? ""),
    face_value_azn: num(s.face_value_azn),
    coupon_rate_pct: num(s.coupon_rate_pct),
    coupon_period_months: num(s.coupon_period_months),
    issue_price_azn: num(s.issue_price_azn),
    total_units: num(s.total_units),
    issue_date: (s.issue_date as string) ?? "",
    maturity_date: (s.maturity_date as string) ?? "",
    status: (s.status as BondSeries["status"]) ?? "active",
    primary_sold: num(s.primary_sold),
    primary_available: num(s.primary_available),
    next_coupon_date: (s.next_coupon_date as string) ?? null,
    best_bid: numOrNull(s.best_bid),
    best_ask: numOrNull(s.best_ask),
    my_units: num(s.my_units),
    my_available: num(s.my_available),
  }));
}

/**
 * Cash the bank has raised from settled primary bond sales of active series —
 * counted into the bank's liquidity next to deposits (bond money can be lent
 * out too). Anon read of an identity-free aggregate RPC, so it works on the
 * public /ismayilbank page; cached like the other bank reads.
 */
export const getBondFundingAzn = unstable_cache(
  async (): Promise<number> => {
    const config = getSupabaseConfig();
    if (!config) return 0;
    const supabase = createClient(config.url, config.anonKey);
    const { data, error } = await supabase.rpc("bond_funding_azn");
    if (error) {
      console.error("[bonds] bond_funding_azn failed:", error);
      return 0;
    }
    const n = Number(data);
    return Number.isFinite(n) ? n : 0;
  },
  ["bond-funding"],
  { revalidate: 60, tags: ["bond-funding"] },
);

export type BondFundingSeries = {
  name: string;
  settledUnits: number;
  proceedsAzn: number;
  faceValueAzn: number;
  couponRatePct: number;
  couponPeriodMonths: number;
  issueDate: string;
  maturityDate: string;
};

/**
 * Per-active-series funding breakdown (settled primary units, cash raised,
 * coupon/maturity parameters) for the liquidity projection. Runs under the
 * caller's session — the RPC is granted to authenticated users only.
 */
export async function getBondFundingBreakdown(): Promise<BondFundingSeries[]> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("bond_funding_breakdown");
  if (error) {
    console.error("[bonds] bond_funding_breakdown failed:", error);
    return [];
  }
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    name: String(r.name ?? ""),
    settledUnits: num(r.settled_units),
    proceedsAzn: num(r.proceeds_azn),
    faceValueAzn: num(r.face_value_azn),
    couponRatePct: num(r.coupon_rate_pct),
    couponPeriodMonths: num(r.coupon_period_months),
    issueDate: (r.issue_date as string) ?? "",
    maturityDate: (r.maturity_date as string) ?? "",
  }));
}

/**
 * Coupon income for `units` bonds expressed per month, in AZN.
 *
 * A coupon lands every `coupon_period_months`, so a monthly figure is an
 * average — but an exact one, not a re-rounded slice: dividing the period
 * coupon (units × face × rate/100 × period/12) by `period` cancels the period
 * entirely and leaves the annual coupon over 12. That means a quarterly and a
 * monthly series of the same rate report the same monthly income, which is the
 * point. Deliberately NOT rounded here — callers sum across series first and
 * round once for display, same discipline as couponAmountAzn.
 */
export function monthlyCouponAzn(
  series: Pick<BondSeries, "face_value_azn" | "coupon_rate_pct">,
  units: number,
): number {
  return (units * series.face_value_azn * (series.coupon_rate_pct / 100)) / 12;
}

export type MyBondHolding = {
  seriesId: string;
  name: string;
  units: number;
  faceValueAzn: number;
  /** units × face value — what the bank repays this holder at maturity. */
  nominalValueAzn: number;
  couponRatePct: number;
  couponPeriodMonths: number;
  /** Average coupon income per month for this holding. */
  monthlyCouponAzn: number;
  maturityDate: string;
  nextCouponDate: string | null;
};

export type MyBondPosition = {
  holdings: MyBondHolding[];
  totalUnits: number;
  /** Σ units × face value across the caller's active series. */
  nominalValueAzn: number;
  /** Σ average monthly coupon income across the caller's active series. */
  monthlyCouponAzn: number;
};

/**
 * The caller's own bond position, valued at nominal — for the balance tiles on
 * /bank. One `bond_market_status` call (the same RPC /bonds uses) without the
 * per-series order books, orders, trades and payments that page also needs.
 *
 * Only ACTIVE series count. `my_units` stays non-zero on a matured series
 * because the settled trades that built the position never go away, but
 * recording the principal payment already returned that money to the holder —
 * counting it again would inflate the balance by a claim the bank has settled.
 */
export async function getMyBondHoldings(): Promise<MyBondPosition> {
  const empty: MyBondPosition = {
    holdings: [],
    totalUnits: 0,
    nominalValueAzn: 0,
    monthlyCouponAzn: 0,
  };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return empty;

  const { data, error } = await supabase.rpc("bond_market_status");
  if (error) {
    console.error("[bonds] bond_market_status failed:", error);
    return empty;
  }

  const holdings = parseSeries((data as Record<string, unknown> | null)?.series)
    .filter((s) => s.status === "active" && s.my_units > 0)
    .map((s) => ({
      seriesId: s.id,
      name: s.name,
      units: s.my_units,
      faceValueAzn: s.face_value_azn,
      nominalValueAzn: s.my_units * s.face_value_azn,
      couponRatePct: s.coupon_rate_pct,
      couponPeriodMonths: s.coupon_period_months,
      monthlyCouponAzn: monthlyCouponAzn(s, s.my_units),
      maturityDate: s.maturity_date,
      nextCouponDate: s.next_coupon_date,
    }))
    .sort((a, b) => b.nominalValueAzn - a.nominalValueAzn);

  return {
    holdings,
    totalUnits: holdings.reduce((sum, h) => sum + h.units, 0),
    nominalValueAzn: holdings.reduce((sum, h) => sum + h.nominalValueAzn, 0),
    monthlyCouponAzn: holdings.reduce((sum, h) => sum + h.monthlyCouponAzn, 0),
  };
}

/** Loads everything the /bonds page needs for the current user in one pass. */
export async function getBondMarketData(): Promise<BondMarketData | null> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  // The page's auth guard already asked GoTrue this request — reuse it.
  const { user } = await getRequestUser();
  if (!user) return null;

  const holderName = displayName(user.user_metadata);

  const [statusRes, ordersRes, tradesRes, paymentsRes] = await Promise.all([
    supabase.rpc("bond_market_status"),
    supabase
      .from("bond_orders")
      .select("id, series_id, user_id, side, units, remaining_units, price, status, created_at")
      .eq("hidden", false)
      .order("created_at", { ascending: false }),
    supabase
      .from("bond_trades")
      .select(
        "id, series_id, buyer_user_id, seller_user_id, buyer_name, seller_name, units, price, counterparty_kind, status, created_at, settled_at",
      )
      .order("created_at", { ascending: false }),
    supabase
      .from("bond_payments")
      .select("id, series_id, payment_kind, due_date, holder_name, units, amount_azn, paid_at")
      .order("paid_at", { ascending: false }),
  ]);

  // An RPC failure would otherwise render as a plausible "no bonds yet"
  // empty state — log loudly so drift is visible in the server logs.
  if (statusRes.error) {
    console.error("[bonds] bond_market_status failed:", statusRes.error);
  }
  if (ordersRes.error) console.error("[bonds] bond_orders select failed:", ordersRes.error);
  if (tradesRes.error) console.error("[bonds] bond_trades select failed:", tradesRes.error);
  if (paymentsRes.error) console.error("[bonds] bond_payments select failed:", paymentsRes.error);

  const rawStatus = (statusRes.data ?? {}) as Record<string, unknown>;
  const isAdmin = Boolean(rawStatus.is_admin);
  const series = parseSeries(rawStatus.series);

  // One book per active series (there are only ever a handful of series).
  const activeSeries = series.filter((s) => s.status === "active");
  const bookResults = await Promise.all(
    activeSeries.map((s) => supabase.rpc("bond_order_book", { p_series_id: s.id })),
  );
  const books: Record<string, BondBookLevel[]> = {};
  activeSeries.forEach((s, i) => {
    books[s.id] = ((bookResults[i].data ?? []) as Record<string, unknown>[]).map((b) => ({
      side: b.side as "buy" | "sell",
      price: num(b.price),
      units: num(b.units),
      holderName: (b.holder_name as string) ?? "",
    }));
  });

  const allOrders = (ordersRes.data ?? []) as BondOrderRow[];
  const allTrades = (tradesRes.data ?? []) as BondTradeRow[];
  const payments = (paymentsRes.data ?? []) as BondPaymentRow[];

  // Primary trades carry no seller user id (the bank side), so İsmayıl's own
  // rows are matched by normalized display name too — same as the share bazar.
  // The FUND_PRINCIPAL_NAME arm covers the admin whose JWT display name drifts
  // from the configured principal name (mirrors lib/market.ts).
  const principal = norm(FUND_PRINCIPAL_NAME);
  const mineByName = (t: BondTradeRow) =>
    (!!holderName &&
      (norm(t.buyer_name) === norm(holderName) || norm(t.seller_name) === norm(holderName))) ||
    (isAdmin && (norm(t.buyer_name) === principal || norm(t.seller_name) === principal));

  const myOrders = allOrders.filter((o) => o.user_id === user.id);
  const myTrades = allTrades.filter(
    (t) => t.buyer_user_id === user.id || t.seller_user_id === user.id || mineByName(t),
  );
  const adminPending = isAdmin ? allTrades.filter((t) => t.status === "pending") : [];

  return {
    user,
    holderName,
    isAdmin,
    series,
    books,
    myOrders,
    myTrades,
    payments,
    adminPending,
  };
}

export type BondPaymentAdminData = {
  /** false when any of the three reads failed — the lists are then partial. */
  ok: boolean;
  series: DueSeries[];
  /** Settled trades only. */
  settledTrades: DueTrade[];
  payments: BondPaymentRow[];
};

// PostgREST caps a response (1000 rows by default), and these two tables
// only grow: one payment row per holder per coupon date. The payment list
// must see the whole book — a recorded date that fell off the end of a
// capped response would come back as an unpaid, overdue payment — so the
// read pages through until it holds as many rows as the table reports. A
// book that will not come whole reads as a failed load, never a short one.
const BOOK_PAGE = 1000;
const BOOK_MAX_PAGES = 100;

type BookPage = {
  data: unknown[] | null;
  error: unknown;
  count: number | null;
};

async function readWholeBook(
  page: (from: number, to: number) => PromiseLike<BookPage>,
): Promise<{ data: unknown[]; error: unknown }> {
  const rows: unknown[] = [];
  for (let i = 0; i < BOOK_MAX_PAGES; i++) {
    const { data, error, count } = await page(rows.length, rows.length + BOOK_PAGE - 1);
    if (error) return { data: rows, error };
    const batch = data ?? [];
    rows.push(...batch);
    if (count == null) {
      return { data: rows, error: new Error("row count missing from the response") };
    }
    if (rows.length >= count) return { data: rows, error: null };
    if (batch.length === 0) break;
  }
  return { data: rows, error: new Error("table did not come whole") };
}

/**
 * The three tables behind the admin's payment list in Tənzimləmələr (every
 * series, every settled trade, every recorded payment) — the inputs of
 * lib/bondPaymentsDue. Runs under the caller's session: the per-row RLS is
 * own-or-admin, so only İsmayıl's render sees the whole book, which is the
 * only render that uses it. Lighter than getBondMarketData (no order books).
 */
export async function getBondPaymentAdminData(
  supabase: SupabaseClient,
): Promise<BondPaymentAdminData> {
  const [seriesRes, tradesRes, paymentsRes] = await Promise.all([
    supabase
      .from("bond_series")
      .select(
        "id, name, face_value_azn, coupon_rate_pct, coupon_period_months, issue_date, maturity_date, status",
      )
      .order("issue_date", { ascending: true }),
    readWholeBook((from, to) =>
      supabase
        .from("bond_trades")
        .select(
          "series_id, buyer_name, seller_name, units, counterparty_kind, created_at, settled_at",
          { count: "exact" },
        )
        .eq("status", "settled")
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
    readWholeBook((from, to) =>
      supabase
        .from("bond_payments")
        .select(
          "id, series_id, payment_kind, due_date, holder_name, units, amount_azn, paid_at",
          { count: "exact" },
        )
        .order("paid_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to),
    ),
  ]);
  if (seriesRes.error) console.error("[bonds] bond_series select failed:", seriesRes.error);
  if (tradesRes.error) console.error("[bonds] bond_trades select failed:", tradesRes.error);
  if (paymentsRes.error) console.error("[bonds] bond_payments select failed:", paymentsRes.error);

  return {
    ok: !seriesRes.error && !tradesRes.error && !paymentsRes.error,
    series: ((seriesRes.data ?? []) as Record<string, unknown>[]).map((s) => ({
      id: String(s.id ?? ""),
      name: String(s.name ?? ""),
      face_value_azn: num(s.face_value_azn),
      coupon_rate_pct: num(s.coupon_rate_pct),
      coupon_period_months: num(s.coupon_period_months),
      issue_date: String(s.issue_date ?? ""),
      maturity_date: String(s.maturity_date ?? ""),
      status: (s.status as DueSeries["status"]) ?? "active",
    })),
    settledTrades: ((tradesRes.data ?? []) as Record<string, unknown>[]).map((t) => ({
      series_id: String(t.series_id ?? ""),
      buyer_name: String(t.buyer_name ?? ""),
      seller_name: String(t.seller_name ?? ""),
      units: num(t.units),
      counterparty_kind: t.counterparty_kind === "p2p" ? "p2p" : "primary",
      created_at: String(t.created_at ?? ""),
      settled_at: t.settled_at == null ? null : String(t.settled_at),
    })),
    payments: ((paymentsRes.data ?? []) as Record<string, unknown>[]).map((p) => ({
      id: String(p.id ?? ""),
      series_id: String(p.series_id ?? ""),
      payment_kind: p.payment_kind === "principal" ? "principal" : "coupon",
      due_date: String(p.due_date ?? ""),
      holder_name: String(p.holder_name ?? ""),
      units: num(p.units),
      amount_azn: num(p.amount_azn),
      paid_at: String(p.paid_at ?? ""),
    })),
  };
}

/**
 * Settled trades and recorded payments, shaped for the money-flow ledger.
 * Runs under the caller's session: the per-row RLS is own-or-admin, so
 * İsmayıl's render sees every row and a holder's render sees their own —
 * the ledger says so when it is the partial view. Series names ride along
 * (bond_series is readable by every signed-in holder).
 */
export async function getBondFlowRows(): Promise<{
  trades: FlowBondTrade[];
  payments: FlowBondPayment[];
}> {
  const empty = { trades: [], payments: [] };
  const supabase = await createSupabaseServerClient();
  if (!supabase) return empty;

  const [seriesRes, tradesRes, paymentsRes] = await Promise.all([
    supabase.from("bond_series").select("id, name"),
    supabase
      .from("bond_trades")
      .select("id, series_id, buyer_name, seller_name, units, price, counterparty_kind, settled_at, created_at")
      .eq("status", "settled"),
    supabase
      .from("bond_payments")
      .select("id, series_id, payment_kind, due_date, holder_name, units, amount_azn, paid_at"),
  ]);
  if (seriesRes.error) console.error("[bonds] bond_series select failed:", seriesRes.error);
  if (tradesRes.error) console.error("[bonds] bond_trades select failed:", tradesRes.error);
  if (paymentsRes.error) console.error("[bonds] bond_payments select failed:", paymentsRes.error);

  const names = new Map<string, string>();
  for (const s of seriesRes.data ?? []) names.set(String(s.id), String(s.name));
  const nameOf = (id: unknown) => names.get(String(id)) ?? "İstiqraz";

  return {
    trades: ((tradesRes.data ?? []) as Record<string, unknown>[]).map((t) => ({
      id: String(t.id),
      seriesName: nameOf(t.series_id),
      buyerName: String(t.buyer_name ?? ""),
      sellerName: String(t.seller_name ?? ""),
      units: num(t.units),
      price: num(t.price),
      counterpartyKind: t.counterparty_kind === "p2p" ? "p2p" : "primary",
      settledAt: String(t.settled_at ?? t.created_at ?? ""),
    })),
    payments: ((paymentsRes.data ?? []) as Record<string, unknown>[]).map((p) => ({
      id: String(p.id),
      seriesName: nameOf(p.series_id),
      paymentKind: p.payment_kind === "principal" ? "principal" : "coupon",
      dueDate: String(p.due_date ?? ""),
      holderName: String(p.holder_name ?? ""),
      units: num(p.units),
      amountAzn: num(p.amount_azn),
      paidAt: String(p.paid_at ?? ""),
    })),
  };
}
