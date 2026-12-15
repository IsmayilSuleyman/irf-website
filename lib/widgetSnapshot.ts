import type { TickerQuote } from "@/lib/marketTicker";
import { dayChangeReference, type NavPoint } from "@/lib/priceHistory";

// The payload of GET /api/widget, the one read of İsmayıl's Android Home
// screen widget. A widget can't sign in or hold a key, so that route
// answers WITHOUT a session. It may therefore carry fund-wide figures and
// public market quotes only: never a holder, a unit count, a fund total or
// anything else about one person. tests/widgetSnapshot.test.ts pins the
// exact keys, so adding a field means changing that test on purpose.

/** The benchmarks the widget lists, in its order (keys of the ticker). */
export const WIDGET_MARKETS = ["gold", "btc", "sp500", "silver"] as const;

/** How many recorded closes ride along for the widget's price line. */
export const WIDGET_CLOSES = 30;

export type WidgetSnapshot = {
  irf: {
    /** The live unit price, AZN: the Sheet price moved by the live fold,
     *  the same figure the dashboard headline shows. */
    price: number;
    /** The newest recorded close, the dashboard's day-change reference. */
    prevClose: number | null;
    /** Fraction vs prevClose, e.g. 0.0084 for +0.84%. */
    changePct: number | null;
    /** The last recorded closes, oldest first (one row per Baku day). */
    closes: number[];
  } | null;
  markets: { key: string; price: number; changePct: number | null }[];
  /** When this answer was built, epoch ms. */
  t: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const r4 = (n: number) => Math.round(n * 10_000) / 10_000;
const r6 = (n: number) => Math.round(n * 1_000_000) / 1_000_000;

export function buildWidgetSnapshot(input: {
  /** The Sheet's unit price, AZN. */
  unitPrice: number | null;
  /** The Sheet's unit count, used only to spread the live delta. */
  totalUnits: number | null;
  /** The live fold's AZN move of the whole fund vs the Sheet. */
  deltaAzn: number | null;
  history: NavPoint[];
  ticker: TickerQuote[];
  now: number;
}): WidgetSnapshot {
  const { unitPrice, totalUnits, deltaAzn, ticker, now } = input;

  let irf: WidgetSnapshot["irf"] = null;
  if (unitPrice != null && Number.isFinite(unitPrice) && unitPrice > 0) {
    // Same formula as the dashboard's unitPriceLiveAzn.
    const live =
      totalUnits != null && totalUnits > 0 && deltaAzn != null && Number.isFinite(deltaAzn)
        ? unitPrice + deltaAzn / totalUnits
        : unitPrice;
    const history = input.history
      .filter((p) => Number.isFinite(p.price) && p.price > 0)
      .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
    const prev = dayChangeReference(history);
    irf = {
      price: r4(live),
      prevClose: prev ? r4(prev.price) : null,
      changePct: prev ? r6(live / prev.price - 1) : null,
      closes: history.slice(-WIDGET_CLOSES).map((p) => r4(p.price)),
    };
  }

  const markets: WidgetSnapshot["markets"] = [];
  for (const key of WIDGET_MARKETS) {
    const q = ticker.find((t) => t.key === key);
    if (!q || !Number.isFinite(q.price) || q.price <= 0) continue;
    markets.push({
      key,
      price: r2(q.price),
      changePct:
        q.changePct != null && Number.isFinite(q.changePct) ? r6(q.changePct) : null,
    });
  }

  return { irf, markets, t: now };
}
