// The fund's own quotes around the unit price. One commission works both
// ways: the fund sells a pay at unit price × (1 + commission) and buys it
// back at unit price × (1 − commission). The live figure is
// fund_config.commission — İsmayıl sets it in Tənzimləmələr — and the
// database prices every order with it (market_status, place_order); the
// functions here only mirror that for display.

/** The commission the fund launched with; the fallback when none is passed. */
export const DEFAULT_COMMISSION = 0.03;

/** The settings form (and the database constraint) accept 0–20 %. */
export const COMMISSION_MAX_PCT = 20;

export const buyPrice = (
  current: number,
  commission: number = DEFAULT_COMMISSION,
): number => current * (1 + commission);

export const sellPrice = (
  current: number,
  commission: number = DEFAULT_COMMISSION,
): number => current * (1 - commission);

/**
 * Best prices a holder can actually transact at, combining the Fund's always-on
 * quotes with the live participant order book:
 *   ask (Alış)  = cheapest way to buy 1 pay = lowest of { Fund ask, lowest sell order }.
 *                 Fund ask counts only while the Fund is selling (fundCanSell);
 *                 null when the Fund isn't selling and no sell orders rest.
 *   bid (Satış) = best price to sell 1 pay  = highest of { Fund bid, highest buy order }.
 *                 Always defined — the Fund buyback is always on.
 */
export function bestQuotes(
  current: number,
  bestBuyOrder: number | null,
  bestSellOrder: number | null,
  fundCanSell: boolean,
  commission: number = DEFAULT_COMMISSION,
): { ask: number | null; bid: number } {
  const askCandidates: number[] = [];
  if (fundCanSell) askCandidates.push(buyPrice(current, commission));
  if (bestSellOrder != null && bestSellOrder > 0) askCandidates.push(bestSellOrder);
  const ask = askCandidates.length ? Math.min(...askCandidates) : null;

  const fundBid = sellPrice(current, commission);
  const bid =
    bestBuyOrder != null && bestBuyOrder > 0
      ? Math.max(fundBid, bestBuyOrder)
      : fundBid;

  return { ask, bid };
}

/**
 * Reads a commission typed as a percentage — "3", "2,5", "2.75 %" — for the
 * settings form and the route behind it (one rule on both sides). Up to two
 * decimals, 0 to COMMISSION_MAX_PCT.
 */
export function parseCommissionPct(
  input: string,
): { pct: number } | { error: string } {
  const text = input.trim().replace(/\s*%$/, "").replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(text)) {
    return { error: "Komissiyanı faizlə yazın — məsələn 3 və ya 2,5." };
  }
  const pct = Number(text);
  if (!Number.isFinite(pct) || pct < 0 || pct > COMMISSION_MAX_PCT) {
    return {
      error: `Komissiya 0–${COMMISSION_MAX_PCT}% aralığında olmalıdır.`,
    };
  }
  return { pct };
}

/** 2.5 (%) → 0.025, free of binary-float dust (the value the database stores). */
export const commissionFromPct = (pct: number): number =>
  Math.round(pct * 100) / 10_000;

/** 0.025 → 2.5 (%), rounded to the two decimals the form accepts. */
export const commissionToPct = (commission: number): number =>
  Math.round(commission * 10_000) / 100;
