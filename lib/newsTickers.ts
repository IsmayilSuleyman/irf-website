import type { AssetQuote } from "@/lib/personalAssets";
import { formatGrouped } from "@/lib/portfolio";

// The tickers pinned to a news item. İsmayıl types them into one field
// ("BTC-USD, İRF"); the news card and the studio's posters show each as a
// chip with its logo, price and day change. Pure and client-safe.

/** The fund's own share. No exchange lists it: its price comes from the
 *  site itself (the dashboard's live unit price), never from Yahoo. */
export const FUND_TICKER = "IRF";

/** What the fund_news.ticker column holds, separators included. */
export const TICKER_FIELD_MAX = 12;

export type NewsTicker = {
  /** As Yahoo spells it ("BTC-USD"), or FUND_TICKER. */
  symbol: string;
  price: number | null;
  currency: "azn" | "usd";
  /** Fraction vs the last close: 0.0124 = +1,24%. */
  dayPct: number | null;
};

/**
 * Every symbol in the field, once each: "btc-usd, İRF" → BTC-USD, IRF.
 * The Azerbaijani İ is a letter of its own, so it has to become a plain I
 * before anything outside the ticker alphabet is dropped.
 */
export function parseTickers(raw: string | null | undefined): string[] {
  const symbols = (raw ?? "")
    .split(/[\s,;/|]+/)
    .map((s) =>
      s
        .replace(/İ/g, "I")
        .toUpperCase()
        .replace(/[^A-Z0-9^.=-]/g, ""),
    )
    .filter((s) => /[A-Z]/.test(s));
  return [...new Set(symbols)];
}

/** What the ticker strip calls the ones whose symbol says little. */
const NAMES: Record<string, string> = {
  [FUND_TICKER]: "İRF",
  "BTC-USD": "Bitcoin",
  "GC=F": "Qızıl",
  "SI=F": "Gümüş",
  "BZ=F": "Neft",
  "^GSPC": "S&P 500",
  "^NDX": "Nasdaq 100",
};

export const tickerName = (symbol: string): string => NAMES[symbol] ?? symbol;

/** The field's text for a list of symbols, with İRF spelled as he writes it. */
export const tickerField = (symbols: string[]): string =>
  symbols.map((s) => (s === FUND_TICKER ? "İRF" : s)).join(", ");

export type TickerMark = "irf" | "btc" | "gold" | "silver" | "sp500" | "nasdaq" | "oil";

/** The app's own marks (components/assetIcons); everything else shows its
 *  company's logo. */
const MARKS: Record<string, TickerMark> = {
  [FUND_TICKER]: "irf",
  "BTC-USD": "btc",
  IBIT: "btc",
  "GC=F": "gold",
  GLDM: "gold",
  "SI=F": "silver",
  SIVR: "silver",
  "^GSPC": "sp500",
  "^NDX": "nasdaq",
  "BZ=F": "oil",
  "CL=F": "oil",
};

export const tickerMark = (symbol: string): TickerMark | null => MARKS[symbol] ?? null;

/** A Yahoo quote as a chip; the live session's price comes first, so the
 *  chip breathes with the rest of the site. */
export function quotedTicker(symbol: string, quote: AssetQuote | undefined): NewsTicker {
  const price = quote?.extPriceUsd ?? quote?.priceUsd ?? null;
  const close = quote?.prevCloseUsd ?? null;
  return {
    symbol,
    price,
    currency: "usd",
    dayPct: price != null && close != null && close > 0 ? price / close - 1 : null,
  };
}

/** "24,31₼" or "91,20$", as the ticker strip prints them. */
export const tickerPrice = (t: NewsTicker): string =>
  t.price == null
    ? ""
    : `${formatGrouped(t.price, 2)}${t.currency === "azn" ? "₼" : "$"}`;

/** "▲ +1,24%" — the arrow keeps it readable without the colour. */
export const tickerMove = (t: NewsTicker): string =>
  t.dayPct == null
    ? ""
    : `${t.dayPct >= 0 ? "▲ +" : "▼ −"}${formatGrouped(Math.abs(t.dayPct) * 100, 2)}%`;
