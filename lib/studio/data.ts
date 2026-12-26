import { headers } from "next/headers";
import { getBankAccounts } from "@/lib/bank";
import { getBankProductTerms } from "@/lib/bankTerms";
import { DEFAULT_TERMS } from "@/lib/bankTermsData";
import { getBondFundingAzn, getBondFundingBreakdown } from "@/lib/bonds";
import { DAILY_REWARD_AZN, bakuDayIso } from "@/lib/dailyReward";
import { getLiveFundDelta } from "@/lib/extendedPortfolio";
import { getFundNews } from "@/lib/fundNews";
import { FUND_TICKER, parseTickers, tickerField, type NewsTicker } from "@/lib/newsTickers";
import { dayChangeReference, getPriceHistory } from "@/lib/priceHistory";
import {
  PURCHASABLE_ASSETS,
  getAssetQuotes,
  getAssetYearCloses,
} from "@/lib/personalAssets";
import { getFundData, getHoldings } from "@/lib/sheets";
import {
  liquidityRatioPct,
  navChanges,
  sectorSlices,
  sortedTerms,
  thinNav,
} from "@/lib/studio/facts";
import { withLogos } from "@/lib/studio/tickers";
import type {
  AssetFact,
  AssetKey,
  FundFacts,
  NavDot,
  StudioData,
} from "@/lib/studio/types";

// Server half of the Reklam studiyası: one parallel pass over the reads the
// posters quote from. Every source is the one the app itself shows — the
// calculators' rate tiers, the bond series, the recorded unit prices — so a
// poster can never advertise a number the site doesn't stand behind.
//
// Each read settles to a fallback instead of rejecting: a Sheets or
// Supabase hiccup costs that one template its live figures, not the page.

/** Posts can run to 8000 characters; the newest few dozen are plenty. */
const NEWS_OFFERED = 40;

async function settle<T>(what: string, read: Promise<T>, fallback: T): Promise<T> {
  try {
    return await read;
  } catch (err) {
    console.error(`[studio] ${what} unavailable:`, err);
    return fallback;
  }
}

export async function loadStudioData(): Promise<StudioData> {
  const asOfIso = bakuDayIso();

  const assetSymbols = PURCHASABLE_ASSETS.map((a) => a.symbol);
  const holdingsRead = getHoldings();
  const [
    terms,
    bondRows,
    fund,
    history,
    holdings,
    accounts,
    bondFunding,
    hdrs,
    quotes,
    closes,
    fundNews,
    liveDelta,
  ] = await Promise.all([
    settle("bank terms", getBankProductTerms(), DEFAULT_TERMS),
    settle("bond series", getBondFundingBreakdown(), []),
    settle("fund data", getFundData(), null),
    settle("price history", getPriceHistory(), []),
    settle("holdings", holdingsRead, []),
    settle("bank accounts", getBankAccounts(), []),
    settle("bond funding", getBondFundingAzn(), 0),
    headers(),
    settle("asset quotes", getAssetQuotes(assetSymbols), {}),
    settle("asset closes", getAssetYearCloses(assetSymbols), {}),
    settle("fund news", getFundNews(), { fresh: [], archive: [] }),
    settle("live price", holdingsRead.then(getLiveFundDelta), { deltaAzn: 0, mode: null }),
  ]);

  const assets: AssetFact[] = [];
  for (const a of PURCHASABLE_ASSETS) {
    const nav: NavDot[] = (closes[a.symbol] ?? [])
      .map((c) => ({ d: String(c.t).slice(0, 10), p: c.close }))
      .filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.d) && c.p > 0);
    const priceUsd = quotes[a.symbol]?.priceUsd ?? nav[nav.length - 1]?.p ?? 0;
    if (!(priceUsd > 0)) continue;
    assets.push({
      key: a.key as AssetKey,
      symbol: a.symbol,
      label: a.label,
      priceUsd,
      nav: thinNav(nav, 260).map((n) => ({ d: n.d, p: Math.round(n.p * 100) / 100 })),
      changes: navChanges(nav, priceUsd, asOfIso),
    });
  }

  const nav: NavDot[] = history
    .map((h) => ({ d: String(h.recordedAt).slice(0, 10), p: h.price }))
    .filter((h) => /^\d{4}-\d{2}-\d{2}$/.test(h.d) && h.p > 0)
    .sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));

  const unitPrice =
    fund && fund.unitPrice > 0 ? fund.unitPrice : (nav[nav.length - 1]?.p ?? 0);

  let fundFacts: FundFacts | null = null;
  if (unitPrice > 0) {
    const { slices, sectorCount } = sectorSlices(holdings);
    // Changes are measured on the full series; only the drawn line is
    // thinned, and never past the days those changes are measured from.
    const changes = navChanges(nav, unitPrice, asOfIso);
    const anchors = new Set(
      Object.values(changes).flatMap((c) => (c ? [c.fromIso] : [])),
    );
    fundFacts = {
      unitPrice,
      changes,
      nav: thinNav(nav, 320, anchors).map((n) => ({
        d: n.d,
        p: Math.round(n.p * 1e4) / 1e4,
      })),
      sectors: slices,
      holdingCount: holdings
        .filter((h) => !h.isCash && h.percent > 0)
        .reduce((n, h) => n + (h.bonds?.length || 1), 0),
      sectorCount,
    };
  }

  // The pinned tickers of the news on offer, and İRF always: its price is
  // the dashboard's live one (the Sheet's, moved by the live fund-wide
  // delta), so a poster agrees with the ticker strip.
  const newsItems = [...fundNews.fresh, ...fundNews.archive].slice(0, NEWS_OFFERED);
  const livePrice =
    fund && fund.totalUnits > 0
      ? unitPrice + liveDelta.deltaAzn / fund.totalUnits
      : unitPrice;
  const lastClose = dayChangeReference(history)?.price ?? 0;
  const pinned = new Map<string, NewsTicker>(
    newsItems.flatMap((n) => n.tickers).map((t) => [t.symbol, t]),
  );
  pinned.set(FUND_TICKER, {
    symbol: FUND_TICKER,
    price: livePrice > 0 ? livePrice : null,
    currency: "azn",
    dayPct: livePrice > 0 && lastClose > 0 ? livePrice / lastClose - 1 : null,
  });
  const tickers = await withLogos([...pinned.values()]);

  const deposits = accounts.reduce((s, a) => s + a.depositedAzn, 0);
  const loans = accounts.reduce((s, a) => s + a.outstandingLoanAzn, 0);

  // Gold and Bitcoin lead: the two the posters are most often about.
  const ORDER: AssetKey[] = ["gold", "btc", "sp500", "silver"];
  assets.sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));

  return {
    asOfIso,
    host: hdrs.get("x-forwarded-host") ?? hdrs.get("host") ?? "",
    deposit: sortedTerms(terms.deposit),
    credit: sortedTerms(terms.credit),
    bonds: bondRows
      .map((b) => ({
        name: b.name,
        ratePct: b.couponRatePct,
        periodMonths: b.couponPeriodMonths,
        faceAzn: b.faceValueAzn,
        maturityIso: String(b.maturityDate).slice(0, 10),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "az")),
    fund: fundFacts,
    // With no accounts read at all the ratio would be a fiction — leave it out.
    liquidityPct:
      accounts.length > 0 ? liquidityRatioPct(deposits, bondFunding, loans) : null,
    rewardAzn: DAILY_REWARD_AZN,
    assets,
    news: newsItems.map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      imageUrl: n.imageUrl,
      dateIso: bakuDayIso(new Date(n.createdAt)),
      tickers: tickerField(parseTickers(n.ticker)),
    })),
    tickers: Object.fromEntries(tickers.map((t) => [t.symbol, t])),
  };
}
