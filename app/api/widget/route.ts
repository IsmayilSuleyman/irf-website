import { NextResponse } from "next/server";
import { getFundData, getHoldings } from "@/lib/sheets";
import { getLiveFundDelta } from "@/lib/extendedPortfolio";
import { getMarketTicker } from "@/lib/marketTicker";
import { getPriceHistory } from "@/lib/priceHistory";
import { buildWidgetSnapshot } from "@/lib/widgetSnapshot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The Android Home screen widget's one read. Deliberately PUBLIC: a widget
// can't sign in or hold a key. It answers with fund-wide figures only (the
// live unit price, its last close and the last 30 closes, which
// price_history already serves to the anon key) plus the public benchmark
// quotes; buildWidgetSnapshot keeps holders, units and totals out. The CDN
// keeps each answer for a minute, so any number of callers costs at most
// one Sheet and Yahoo round a minute.
export async function GET() {
  const [fund, holdings, history, ticker] = await Promise.all([
    getFundData().catch(() => null),
    getHoldings().catch(() => []),
    getPriceHistory().catch(() => []),
    getMarketTicker(),
  ]);
  const delta = fund
    ? await getLiveFundDelta(holdings).catch(() => null)
    : null;

  const snapshot = buildWidgetSnapshot({
    unitPrice: fund?.unitPrice ?? null,
    totalUnits: fund?.totalUnits ?? null,
    deltaAzn: delta?.deltaAzn ?? null,
    history,
    ticker,
    now: Date.now(),
  });

  if (!snapshot.irf && snapshot.markets.length === 0) {
    return NextResponse.json(
      { error: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.json(snapshot, {
    headers: {
      "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
    },
  });
}
