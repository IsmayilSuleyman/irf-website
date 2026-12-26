import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  FUND_TICKER,
  parseTickers,
  quotedTicker,
  type NewsTicker,
} from "@/lib/newsTickers";
import { getAssetQuotes } from "@/lib/personalAssets";

// Fondumuz haqqında xəbərlər: dated posts by İsmayıl (title, body, optional
// picture). Fresh items — the last month — headline the dashboard; older
// ones stay reachable in the card's archive. Rows live in Supabase
// (fund_news, admin-write RLS).

export type FundNewsItem = {
  id: string;
  title: string;
  body: string;
  imageUrl: string | null;
  createdAt: string;
  /** Pre-formatted Baku date ("16 avqust 2026") — hydration-safe. */
  dateLabel: string;
  /** The pinned tickers as stored ("BTC-USD,IRF"), for the edit form. */
  ticker: string | null;
  /** The same, each with its live quote. The fund's own share comes without
   *  one: whoever shows the item knows the live unit price. */
  tickers: NewsTicker[];
  /** Still inside the post-publication edit window (decided server-side so
   *  the boundary can't flip between SSR and hydration). */
  editable: boolean;
};

export type FundNews = {
  fresh: FundNewsItem[];
  archive: FundNewsItem[];
};

const AZ_MONTHS = [
  "yanvar", "fevral", "mart", "aprel", "may", "iyun",
  "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr",
];

function bakuDateLabel(iso: string): string {
  const ms = new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms + 4 * 3_600_000); // Baku is fixed UTC+4
  return `${d.getUTCDate()} ${AZ_MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** A month on the front page, the archive after. */
const FRESH_WINDOW_MS = 31 * 86_400_000;

/** İsmayıl can correct a post for a week after publishing it. */
export const NEWS_EDIT_WINDOW_MS = 7 * 86_400_000;

export function isNewsEditable(createdAt: string, now = Date.now()): boolean {
  const ms = new Date(createdAt).getTime();
  return Number.isFinite(ms) && now - ms < NEWS_EDIT_WINDOW_MS;
}

export async function getFundNews(): Promise<FundNews> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { fresh: [], archive: [] };
  const { data, error } = await supabase
    .from("fund_news")
    .select("id,title,body,image_url,ticker,created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) {
    console.error("[fund-news] fetch failed:", error.message);
    return { fresh: [], archive: [] };
  }
  const now = Date.now();
  const cutoff = now - FRESH_WINDOW_MS;
  // Pinned tickers get their live daily change in one quote round; a quote
  // outage just leaves the chips off.
  const listed = (data ?? [])
    .flatMap((r) => parseTickers(r.ticker))
    .filter((s) => s !== FUND_TICKER);
  const quotes = listed.length > 0 ? await getAssetQuotes(listed) : {};
  const items: FundNewsItem[] = (data ?? []).map((r) => {
    return {
      id: String(r.id),
      title: String(r.title),
      body: String(r.body),
      imageUrl: r.image_url ? String(r.image_url) : null,
      createdAt: String(r.created_at),
      dateLabel: bakuDateLabel(String(r.created_at)),
      ticker: r.ticker ? String(r.ticker) : null,
      tickers: parseTickers(r.ticker).map((symbol) =>
        symbol === FUND_TICKER
          ? { symbol, price: null, currency: "azn", dayPct: null }
          : quotedTicker(symbol, quotes[symbol]),
      ),
      editable: isNewsEditable(String(r.created_at), now),
    };
  });
  return {
    fresh: items.filter((i) => new Date(i.createdAt).getTime() >= cutoff),
    archive: items.filter((i) => new Date(i.createdAt).getTime() < cutoff),
  };
}
