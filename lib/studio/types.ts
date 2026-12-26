import type { ProductTerm } from "@/lib/bankTermsData";
import type { NewsTicker } from "@/lib/newsTickers";

// Reklam studiyası (/studio) — shared, client-safe types.
//
// Naming rule for this whole feature: nothing is called "ad", "ads",
// "advert" or "banner" — not the route, not a class name, not an element
// id. Content blockers match exactly those tokens in URLs and selectors,
// and a blocked chunk or a hidden <div> would break the page for the one
// person it exists for. The thing being made is a "poster" everywhere.

export type Brand = "irf" | "bank";
export type StyleId = "light" | "dark" | "bold";
export type MotifId = "mark" | "lines" | "dots" | "none";
export type FormatId = "story" | "portrait" | "square" | "wide";
export type PeriodId = "m1" | "m3" | "ytd" | "y1" | "all";

export type TemplateId =
  | "deposit"
  | "credit"
  | "bond"
  | "reward"
  | "trust"
  | "growth"
  | "share"
  | "mix"
  | "manifest"
  | "reasons"
  | "news"
  | "article"
  | "asset";

export type Format = {
  id: FormatId;
  label: string;
  ratio: string;
  w: number;
  h: number;
  /** Where this size is usually posted. */
  hint: string;
};

// Every format has a 1080px short side, so the renderer's sizes are plain
// pixels — only the arrangement changes with the aspect ratio.
export const FORMATS: Format[] = [
  { id: "story", label: "Hekayə", ratio: "9:16", w: 1080, h: 1920, hint: "WhatsApp statusu, Instagram hekayəsi" },
  { id: "portrait", label: "Portret", ratio: "4:5", w: 1080, h: 1350, hint: "Instagram lenti" },
  { id: "square", label: "Kvadrat", ratio: "1:1", w: 1080, h: 1080, hint: "Post, qrup şəkli" },
  { id: "wide", label: "Üfüqi", ratio: "16:9", w: 1920, h: 1080, hint: "Ekran, təqdimat, Telegram" },
];

export const formatById = (id: FormatId): Format =>
  FORMATS.find((f) => f.id === id) ?? FORMATS[0];

export const STYLES: { id: StyleId; label: string }[] = [
  { id: "light", label: "Açıq" },
  { id: "dark", label: "Gecə" },
  { id: "bold", label: "Parlaq" },
];

export const MOTIFS: { id: MotifId; label: string }[] = [
  { id: "mark", label: "Xaç" },
  { id: "lines", label: "Zolaq" },
  { id: "dots", label: "Nöqtə" },
  { id: "none", label: "Sadə" },
];

/** What one poster is: a brand, a template, a look and its texts. The
 *  format is NOT part of it — one spec renders into every size. */
export type PosterSpec = {
  brand: Brand;
  template: TemplateId;
  style: StyleId;
  motif: MotifId;
  /** Every editable text on the poster, keyed by field. */
  values: Record<string, string>;
};

export type BondFact = {
  name: string;
  ratePct: number;
  periodMonths: number;
  faceAzn: number;
  maturityIso: string;
};

export type NavDot = {
  /** YYYY-MM-DD */
  d: string;
  /** unit price, AZN */
  p: number;
};

export type PeriodFact = {
  /** Fractional change of the unit price over the period (0.184 = +18,4%). */
  pct: number;
  /** Day of the reference price the change is measured from. */
  fromIso: string;
};

export type SectorSlice = { name: string; pct: number };

export type AssetKey = "gold" | "btc" | "sp500" | "silver";

/** One of the ETFs İsmayılBank buys for holders (lib/personalAssets). */
export type AssetFact = {
  key: AssetKey;
  symbol: string;
  label: string;
  priceUsd: number;
  /** Daily closes in USD, oldest first, about a year. */
  nav: NavDot[];
  changes: Record<PeriodId, PeriodFact | null>;
};

/** One post from «Fondumuz haqqında xəbərlər» (lib/fundNews). */
export type NewsFact = {
  id: string;
  title: string;
  body: string;
  imageUrl: string | null;
  /** Baku calendar day it was published, YYYY-MM-DD. */
  dateIso: string;
  /** Its pinned tickers, as the studio's field shows them: "BTC-USD, İRF". */
  tickers: string;
};

/** A ticker chip: the quote, and the company logo as a data URL (null where
 *  the app draws a mark of its own, or there is no logo). */
export type TickerFact = NewsTicker & { logo: string | null };

export type FundFacts = {
  unitPrice: number;
  /** Recorded unit prices, oldest first, thinned for the wire. */
  nav: NavDot[];
  changes: Record<PeriodId, PeriodFact | null>;
  /** Largest sectors first, the tail folded into "Digər"; sums to 1. */
  sectors: SectorSlice[];
  holdingCount: number;
  sectorCount: number;
};

/**
 * The live figures the posters quote. Everything here is either already
 * public on /ismayilbank (rate tiers, the liquidity ratio) or a number
 * about the fund as a whole (unit price, its change, sector weights) — no
 * balances, no holders, nothing per person. `news` is the exception: posts
 * written for signed-in members, which İsmayıl may choose to share.
 */
export type StudioData = {
  /** Baku calendar day the figures were read, YYYY-MM-DD. */
  asOfIso: string;
  /** Host the studio was opened on — the default address on the poster. */
  host: string;
  deposit: ProductTerm[];
  credit: ProductTerm[];
  bonds: BondFact[];
  fund: FundFacts | null;
  liquidityPct: number | null;
  rewardAzn: number;
  /** The purchasable assets with their live prices; empty when Yahoo is down. */
  assets: AssetFact[];
  /** The fund's news, newest first. */
  news: NewsFact[];
  /** Live quotes by symbol: İRF, and every ticker the news items pin. */
  tickers: Record<string, TickerFact>;
};
