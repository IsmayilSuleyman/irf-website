"use server";

import { isOwnerEmail } from "@/lib/fundSettings";
import { FUND_TICKER, parseTickers } from "@/lib/newsTickers";
import { lookUpTickers } from "@/lib/studio/tickers";
import type { TickerFact } from "@/lib/studio/types";
import { getSupabaseServerUser } from "@/lib/supabase/server";

/** More than a poster can show, and a cap on what one call can ask Yahoo. */
const MOST = 6;

/**
 * Quotes and logos for tickers typed into the studio, which the page didn't
 * come with. Owner only, like the page. İRF is not looked up: the page
 * always brings it, and Yahoo doesn't list it.
 */
export async function findTickers(raw: string): Promise<TickerFact[]> {
  const { user } = await getSupabaseServerUser();
  if (!isOwnerEmail(user?.email)) return [];
  const symbols = parseTickers(raw)
    .filter((s) => s !== FUND_TICKER)
    .slice(0, MOST);
  return symbols.length > 0 ? lookUpTickers(symbols) : [];
}
