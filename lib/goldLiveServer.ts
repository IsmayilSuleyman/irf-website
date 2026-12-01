import { unstable_cache } from "next/cache";
import {
  GOLD_LINK_SYMBOL,
  goldLiveQuoteOf,
  type GoldLiveQuote,
} from "@/lib/goldLive";
import {
  getDailyCloses,
  getExtendedQuotes,
  type DailyClose,
  type ExtendedQuote,
} from "@/lib/yahoo";

// Server reads behind the live gold offer (lib/goldLive has the math).
// The quote sits behind a 1s shared cache, so however many tabs poll,
// Yahoo sees at most about one GLDM call a second; the closes change once
// a day and are cached for ten minutes.

const getCachedGldmQuote = unstable_cache(
  async (): Promise<ExtendedQuote | null> => {
    const map = await getExtendedQuotes([GOLD_LINK_SYMBOL]);
    return map.get(GOLD_LINK_SYMBOL) ?? null;
  },
  ["gold-live-gldm-quote-v1"],
  { revalidate: 1 },
);

const getCachedGldmCloses = unstable_cache(
  () => getDailyCloses(GOLD_LINK_SYMBOL, 14),
  ["gold-live-gldm-closes-v1"],
  { revalidate: 600 },
);

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`${what} timeout`)), ms),
    ),
  ]);
}

/** GLDM right now, or null when Yahoo can't be read in time. */
export async function getGoldLiveQuote(): Promise<GoldLiveQuote | null> {
  try {
    return goldLiveQuoteOf(
      await withTimeout(getCachedGldmQuote(), 3000, "gldm quote"),
    );
  } catch (err) {
    console.error("[gold-live] GLDM quote failed:", err);
    return null;
  }
}

/** GLDM's recent daily closes (the anchor's source), or null. */
export async function getGoldCloses(): Promise<DailyClose[] | null> {
  try {
    return await withTimeout(getCachedGldmCloses(), 4000, "gldm closes");
  } catch (err) {
    console.error("[gold-live] GLDM closes failed:", err);
    return null;
  }
}
