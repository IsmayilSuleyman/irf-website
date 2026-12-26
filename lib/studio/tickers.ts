import { unstable_cache } from "next/cache";
import { holdingLogoUrl } from "@/lib/logos";
import { quotedTicker, tickerMark, type NewsTicker } from "@/lib/newsTickers";
import { getAssetQuotes } from "@/lib/personalAssets";
import type { TickerFact } from "@/lib/studio/types";

// Server half of the posters' ticker chips. The logo CDN grants no
// cross-origin use, so a canvas that draws a logo straight from it could
// never be exported; the logos travel inside the page's data instead (about
// a kilobyte each).

const LOGO_TIMEOUT_MS = 3000;
const LOGO_MAX_BYTES = 60_000;

const getCachedLogo = unstable_cache(
  async (url: string): Promise<string | null> => {
    const res = await fetch(`${url}&size=200`, {
      signal: AbortSignal.timeout(LOGO_TIMEOUT_MS),
    });
    // No logo for this ticker is an answer worth keeping; an outage isn't,
    // and a thrown error is never cached.
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`logo host answered ${res.status}`);
    if (!res.headers.get("content-type")?.startsWith("image/png")) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > LOGO_MAX_BYTES) return null;
    return `data:image/png;base64,${bytes.toString("base64")}`;
  },
  ["studio-ticker-logo"],
  { revalidate: 86_400 },
);

/** The ticker's company logo as a data URL; null when it has none, or a
 *  mark of the app's own. */
async function tickerLogo(symbol: string): Promise<string | null> {
  if (tickerMark(symbol)) return null;
  const url = holdingLogoUrl(symbol);
  if (!url) return null;
  try {
    return await getCachedLogo(url);
  } catch (err) {
    console.error(`[studio] logo of ${symbol} unavailable:`, err);
    return null;
  }
}

export const withLogos = (tickers: NewsTicker[]): Promise<TickerFact[]> =>
  Promise.all(tickers.map(async (t) => ({ ...t, logo: await tickerLogo(t.symbol) })));

/** Quote and logo of each symbol. One Yahoo doesn't know has no price. */
export async function lookUpTickers(symbols: string[]): Promise<TickerFact[]> {
  const quotes = await getAssetQuotes(symbols);
  return withLogos(symbols.map((s) => quotedTicker(s, quotes[s])));
}
