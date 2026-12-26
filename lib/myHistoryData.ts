import type { SupabaseClient } from "@supabase/supabase-js";
import { getAzerGoldPrices } from "@/lib/azergold";
import { getBankAccounts } from "@/lib/bank";
import { isSameHolder } from "@/lib/bankFounder";
import { couponAmountAzn, getMyBondHoldings } from "@/lib/bonds";
import {
  buildMyHistory,
  buildUpcoming,
  type HistoryDailyRow,
  type HistoryRow,
  type HistoryTrade,
  type UpcomingRow,
} from "@/lib/myHistory";
import { PURCHASABLE_ASSETS } from "@/lib/personalAssets";
import { priceGoldHoldings, productIdOf } from "@/lib/physicalGold";
import { getAssetTransactions, getGoldHoldingRows, getTransactions } from "@/lib/sheets";

// Reads every source of the Əməliyyatlarım page and hands back the viewer's
// own rows only. A source that can't be read is named in `missing`, so the
// page says "this part didn't load" instead of passing a short list off as
// the whole history.

export type MyHistory = {
  rows: HistoryRow[];
  upcoming: UpcomingRow[];
  /** Labels of the sources that failed to load. */
  missing: string[];
};

type Raw = Record<string, unknown>;

// PostgREST returns at most 1000 rows a call; daily interest alone passes
// that in three years, so every read is paged.
const PAGE = 1000;
const MAX_PAGES = 50;

async function readAll(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<Raw[]> {
  const out: Raw[] = [];
  for (let i = 0; i < MAX_PAGES; i += 1) {
    const { data, error } = await page(i * PAGE, (i + 1) * PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as Raw[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

const text = (v: unknown) => (v == null ? "" : String(v));
const id = (v: unknown) => (v == null ? null : String(v));

const toTrade = (t: Raw): HistoryTrade => ({
  id: text(t.id),
  buyerUserId: id(t.buyer_user_id),
  sellerUserId: id(t.seller_user_id),
  buyerName: text(t.buyer_name),
  sellerName: text(t.seller_name),
  units: Number(t.units),
  price: Number(t.price),
  kind: text(t.counterparty_kind),
  status: text(t.status),
  at: text(t.settled_at ?? t.created_at),
});

export async function loadMyHistory(
  supabase: SupabaseClient,
  userId: string,
  holderName: string,
): Promise<MyHistory> {
  const missing = new Set<string>();
  const guard = async <T,>(label: string, read: Promise<T[]>): Promise<T[]> => {
    try {
      return await read;
    } catch (err) {
      console.error(`[my-history] ${label} read failed:`, err);
      missing.add(label);
      return [];
    }
  };
  // The sheet readers swallow an outage and answer [] — but these tabs always
  // hold somebody's rows, so an empty one means it wasn't read.
  const sheet = async <T,>(label: string, read: Promise<T[]>): Promise<T[]> => {
    const rows = await guard(label, read);
    if (rows.length === 0) missing.add(label);
    return rows;
  };

  const TRADE_COLUMNS =
    "id, buyer_user_id, seller_user_id, buyer_name, seller_name, units, price, counterparty_kind, status, settled_at, created_at";
  const dailyRows = async (table: string, day: string): Promise<HistoryDailyRow[]> =>
    (
      await readAll((from, to) =>
        supabase
          .from(table)
          .select(`${day}, amount_azn, settled_at`)
          .eq("user_id", userId)
          .order(day)
          .range(from, to),
      )
    ).map((r) => ({
      date: text(r[day]),
      amountAzn: Number(r.amount_azn),
      settled: r.settled_at != null,
    }));

  const [shares, trades, assets, goldRows, bondTrades, series, payments, accounts, interest, rewards, bonds] =
    await Promise.all([
      sheet("Paylar", getTransactions()),
      guard(
        "Paylar",
        readAll((from, to) =>
          supabase
            .from("trades")
            .select(TRADE_COLUMNS)
            .in("status", ["settled", "pending"])
            .order("id")
            .range(from, to),
        ),
      ),
      sheet("Aktivlər", getAssetTransactions()),
      guard("Aktivlər", getGoldHoldingRows()),
      guard(
        "İstiqrazlar",
        readAll((from, to) =>
          supabase
            .from("bond_trades")
            .select(`${TRADE_COLUMNS}, series_id`)
            .in("status", ["settled", "pending"])
            .order("id")
            .range(from, to),
        ),
      ),
      guard(
        "İstiqrazlar",
        readAll((from, to) =>
          supabase.from("bond_series").select("id, name").order("id").range(from, to),
        ),
      ),
      guard(
        "İstiqrazlar",
        readAll((from, to) =>
          supabase
            .from("bond_payments")
            .select("id, series_id, payment_kind, units, amount_azn, paid_at")
            .eq("user_id", userId)
            .order("id")
            .range(from, to),
        ),
      ),
      sheet("Kredit", getBankAccounts()),
      guard("Faiz və mükafat", dailyRows("bank_interest_accruals", "accrual_date")),
      guard("Faiz və mükafat", dailyRows("daily_reward_claims", "claim_date")),
      guard("İstiqrazlar", getMyBondHoldings().then((b) => b.holdings)),
    ]);

  const seriesName = new Map(series.map((s) => [text(s.id), text(s.name)]));
  const nameOf = (v: unknown) => seriesName.get(text(v)) ?? "İstiqraz";

  // AzerGold's catalog is asked only when the viewer owns a piece.
  const myGold = goldRows.filter((g) => isSameHolder(g.holderName, holderName));
  const goldPrices = myGold.length > 0 ? await getAzerGoldPrices().catch(() => null) : null;

  const rows = buildMyHistory({
    userId,
    holderName,
    shares,
    trades: trades.map(toTrade),
    assets,
    assetLabels: Object.fromEntries(PURCHASABLE_ASSETS.map((a) => [a.symbol, a.label])),
    gold: myGold.map((g) => {
      const productId = productIdOf(g.productRef);
      const [line] = productId
        ? priceGoldHoldings([{ productId, count: g.count }], goldPrices)
        : [];
      return {
        holderName: g.holderName,
        date: g.date,
        title: line ? `${line.title} ${line.weightLabel}`.trim() : "Fiziki qızıl",
        count: g.count,
      };
    }),
    bondTrades: bondTrades.map((t) => ({ ...toTrade(t), seriesName: nameOf(t.series_id) })),
    bondPayments: payments.map((p) => ({
      id: text(p.id),
      seriesName: nameOf(p.series_id),
      kind: p.payment_kind === "principal" ? "principal" : "coupon",
      units: Number(p.units),
      amountAzn: Number(p.amount_azn),
      paidAt: text(p.paid_at),
    })),
    accounts,
    interest,
    rewards,
  });

  const upcoming = buildUpcoming({
    holderName,
    accounts,
    bonds: bonds.map((b) => ({
      seriesId: b.seriesId,
      name: b.name,
      periodMonths: b.couponPeriodMonths,
      nextCouponDate: b.nextCouponDate,
      couponAzn: couponAmountAzn(
        {
          face_value_azn: b.faceValueAzn,
          coupon_rate_pct: b.couponRatePct,
          coupon_period_months: b.couponPeriodMonths,
        },
        b.units,
      ),
    })),
  });

  return { rows, upcoming, missing: [...missing] };
}
