import Link from "next/link";
import { cookies } from "next/headers";
import { Suspense, type ReactNode } from "react";
import {
  getAssetTransactions,
  getFundData,
  getHolderByName,
  getHoldings,
  getTransactions,
  getDebts,
  computeHolderPerformance,
  computeHolderValueHistory,
  computeHoldingDeltaSince,
} from "@/lib/sheets";
import {
  buildAssetHolderSummaries,
  buildAssetPositions,
  getAssetRowSparks,
  getAssetQuotes,
  getAssetValueOverlay,
  PURCHASABLE_ASSETS,
} from "@/lib/personalAssets";
import { AssetHoldingsCard } from "@/components/AssetHoldingsCard";
import {
  getPriceHistory,
  computePeriodChanges,
  dayChangeReference,
} from "@/lib/priceHistory";
import { getHolderMarketState } from "@/lib/holdings";
import { parseSheetDateMs } from "@/lib/sheetDates";
import { getMarketQuotes } from "@/lib/market";
import { requireFamilyUser } from "@/lib/auth-guard";
import { displayNameOf, formatBakuDate, initialsOf } from "@/lib/user";
import { Header } from "@/components/Header";
// Lazy client wrappers: the recharts-powered cards hydrate from their own
// on-demand chunk instead of riding in the dashboard's first-load JS.
import { PerformanceChart } from "@/components/PerformanceChartLazy";
import { PortfolioPie } from "@/components/PortfolioPieLazy";
import { DebtPanel } from "@/components/DebtPanelLazy";
import { ChartSummary, Greeting, HeroPrice } from "@/components/HeroPrice";
import { MarketTickerStrip } from "@/components/MarketTickerStrip";
import { MarketRailCard } from "@/components/MarketRailCard";
import {
  getHoldingsTicker,
  getMarketTicker,
  type TickerQuote,
} from "@/lib/marketTicker";
import { isTickerSymbol } from "@/lib/yahoo";
import { FundNewsCard } from "@/components/FundNewsCard";
import { getFundNews } from "@/lib/fundNews";
import { DailyRewardCard } from "@/components/DailyRewardCard";
import { getDailyRewardState } from "@/lib/dailyReward";
import { MotionSection } from "@/components/MotionSection";
import { GoogleLinkBanner } from "@/components/GoogleLinkBanner";
import { parseGoogleLinkStatus } from "@/lib/googleLink";
import {
  getPurchaseCadence,
  getWeeklyBudgetAzn,
  isOwnerEmail,
} from "@/lib/fundSettings";
import { AllocationList } from "@/components/AllocationList";
import { SectorBreakdown } from "@/components/SectorBreakdown";
import { RefreshButton } from "@/components/RefreshButton";
import { ShareholdersList } from "@/components/ShareholdersList";
import { DailySummaryCard } from "@/components/DailySummaryCard";
import { PrivacyProvider } from "@/components/PrivacyProvider";
import { LivePricingProvider } from "@/components/LivePricing";
import { getMinuteSeries, type MinutePoint } from "@/lib/minuteSeries";
import {
  dailySparkWindows,
  latestSessionSpark,
  type RowSparkSet,
} from "@/lib/sparkRanges";
import { FundValueChart } from "@/components/FundValueChartLazy";
import { MarketCountdown } from "@/components/MarketCountdown";
import { AutoRetry } from "@/components/AutoRetry";
import { sectorColor, mixWithWhite } from "@/lib/sectorColors";
import { computeDebtProjections, computeDebtSchedule } from "@/lib/debtSchedule";
import { after } from "next/server";
import { refreshExtendedHours } from "@/lib/watchlistExtended";
import {
  currentUsRegularSession,
  currentUsSession,
  getExtendedHistory,
  getExtendedPortfolio,
  getRegularHistory,
  getRegularPortfolio,
  historyModeFor,
  recordSessionSnapshot,
  type SessionHistoryPoint,
} from "@/lib/extendedPortfolio";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  ExtendedHoursBadge,
  ExtendedHoursPlaceholder,
} from "@/components/ExtendedHoursBadge";
import { buildMomentumItems, getSpyReferences } from "@/lib/momentumData";
import {
  DEFAULT_WEIGHTS,
  portfolioRet13w,
  scoreUniverse,
} from "@/lib/momentum";
import {
  AlphaCompare,
  HealthGauge,
  PortfolioAnalysis,
} from "@/components/PortfolioAnalysis";
import {
  currentBakuMonthKey,
  currentBakuWeekStart,
  fetchMomentumWeeks,
  recordMomentumWeek,
  withCurrentWeek,
} from "@/lib/momentumWeekData";
import {
  aggregateMonthlyPeriods,
  buildTicket,
  resolveAdvised,
  type WeekScores,
} from "@/lib/buyTicket";
import { resolveSellSignals } from "@/lib/sellSignals";
import { BuyTicketPodium } from "@/components/BuyTicketPodium";
import { fundBondRow, isBondSector } from "@/lib/fundBonds";
import { isDepositSector } from "@/lib/fundDeposits";
import { computePolicyReport } from "@/lib/investmentPolicy";
import { getMarketSignals } from "@/lib/marketSignals";
import { InvestmentPolicyCard } from "@/components/InvestmentPolicyCard";
import { MarketSignalsPanel } from "@/components/MarketSignalsPanel";

export const dynamic = "force-dynamic";

/**
 * A ticker-fed card behind its own Suspense boundary: `render` runs once
 * both Yahoo baskets are in. The fallback is the same card drawn with
 * empty baskets — the İRF tile alone, nothing reflowing — so a cold Yahoo
 * cache delays only the benchmark tiles, never the page. Warm, the baskets
 * resolve long before React reaches the boundary and it renders inline.
 */
function TickerSlot({
  tickers,
  render,
}: {
  tickers: Promise<[TickerQuote[], TickerQuote[]]>;
  render: (quotes: TickerQuote[], holdings: TickerQuote[]) => ReactNode;
}) {
  return (
    <Suspense fallback={render([], [])}>
      <TickerSlotContent tickers={tickers} render={render} />
    </Suspense>
  );
}

async function TickerSlotContent({
  tickers,
  render,
}: {
  tickers: Promise<[TickerQuote[], TickerQuote[]]>;
  render: (quotes: TickerQuote[], holdings: TickerQuote[]) => ReactNode;
}) {
  const [quotes, holdings] = await tickers;
  return <>{render(quotes, holdings)}</>;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await requireFamilyUser();
  const sp = await searchParams;
  // "Link your Google account" banner (GoogleLinkBanner): only while this
  // login has no Google identity; ?google= carries the callback's outcome.
  const hasGoogle = (user.identities ?? []).some((i) => i.provider === "google");
  const googleStatus = parseGoogleLinkStatus(sp.google);

  // Push Yahoo pre/after-market quotes into the Watchlist tab after the
  // response is sent (throttled inside; a failure never affects the page).
  after(() => refreshExtendedHours().catch(() => undefined));
  // Hide-amounts (eye button) state — read server-side so SSR renders the
  // masked state directly, with no flash of visible amounts on load.
  const amountsHidden =
    (await cookies()).get("irf-hide-amounts")?.value === "1";

  const name = displayNameOf(user.user_metadata);
  const isAdmin = isOwnerEmail(user.email);

  // Supabase reads that need only the viewer — not the Sheet — start NOW,
  // alongside the big parallel pass below, instead of queueing behind it
  // (they used to begin only once the slowest Sheet/Yahoo read was back,
  // adding a whole sequential round — the minute series alone is the
  // heaviest query the page makes). Each strand settles to a fallback
  // rather than rejecting, so an early failure can't surface as an
  // unhandled rejection while the main pass is still in flight.
  //
  // Günlük mükafat state for the card under the strategy statement. null
  // (no card) when Supabase or the claims table is unavailable.
  const rewardStatePromise = (async () => {
    const sb = await createSupabaseServerClient();
    if (!sb) return null;
    const state = await getDailyRewardState(sb, user.id);
    return state.available ? state : null;
  })().catch(() => null);
  // Minutely snapshot tiers for the fine chart ranges (1G/1H, richer 1 AY)
  // and the fund view's value chart. null while the recorder is young —
  // the charts then keep their daily-only ranges.
  const minuteSeriesPromise = (async () => {
    const sb = await createSupabaseServerClient();
    if (!sb) return null;
    return getMinuteSeries(sb, name ?? null);
  })().catch(() => null);
  // The session hover-graph reads and past weeks of momentum scores (the
  // buy ticket's hysteresis replay) share one client. The extended-session
  // history is fetched for the window the New York clock names; the fold
  // below can still settle on a different one (a quiet night session holds
  // the after-market close), and then fetches that one instead.
  const histSupabasePromise = createSupabaseServerClient();
  const sessionAtStart = currentUsSession();
  const regularHistoryPromise = histSupabasePromise
    .then((sb) => (sb ? getRegularHistory(sb) : []))
    .catch(() => [] as SessionHistoryPoint[]);
  const momentumWeeksPromise = histSupabasePromise
    .then((sb) => (sb ? fetchMomentumWeeks(sb) : []))
    .catch(() => [] as WeekScores[]);
  const speculativeExtHistory = sessionAtStart
    ? histSupabasePromise
        .then((sb) => (sb ? getExtendedHistory(sb, sessionAtStart) : []))
        .catch(() => [] as SessionHistoryPoint[])
    : null;

  // The Yahoo baskets behind the phone strip and the desktop Bazar card
  // stream in behind their own Suspense boundaries instead of holding the
  // whole page: warm they answer from the 60s cache in milliseconds, but
  // cold (a fresh deploy, a new holding) the holdings basket alone is
  // ~25 Yahoo chart calls plus the cookie/crumb handshake — 2-3 s that
  // used to gate the first byte of every card. Both degrade to [] (the
  // strip then shows just the İRF tile), so neither can reject.
  const marketTickerPromise = getMarketTicker().catch(() => [] as TickerQuote[]);
  // Reads the same cached sheet holdings itself, so it runs alongside
  // everything else instead of waiting on the getHoldings() result.
  const holdingsTickerPromise = getHoldingsTicker().catch(
    () => [] as TickerQuote[],
  );
  const tickersPromise = Promise.all([
    marketTickerPromise,
    holdingsTickerPromise,
  ]);

  const [holder, fund, priceHistory, transactions, holdings, fundNews, debts, marketState, marketQuotes, spyRefs, weeklyBudgetAzn, purchaseCadence, marketSignals, assetTxs] =
    await Promise.all([
      getHolderByName(name),
      getFundData(),
      getPriceHistory(),
      getTransactions(),
      getHoldings(),
      getFundNews(),
      isAdmin ? getDebts() : Promise.resolve([]),
      getHolderMarketState(name),
      getMarketQuotes(),
      getSpyReferences(),
      getWeeklyBudgetAzn(),
      getPurchaseCadence(),
      getMarketSignals(),
      getAssetTransactions(),
    ]);
  const canEditStrategy = isAdmin;
  // The header gear opens Tənzimləmələr, which gates on is_fund_admin() —
  // so the gear asks the database the same question (market_status carries
  // the answer) rather than the owner-email check above.
  const showSettings = marketQuotes?.isAdmin ?? false;

  // Shared by the policy card and the carousel's "Bazar siqnalları" slide.
  const policyReport = computePolicyReport(holdings);

  // Non-cash holdings scored by the momentum engine (Watchlist R..U columns
  // + SPY relative strength). Empty when the sheet lacks the columns.
  const momentumItems = buildMomentumItems(holdings, spyRefs);
  // Default-weights scoring, shared by the holdings drill-down, the pie-slot
  // carousel and the weekly buy ticket.
  const momentumDefault = scoreUniverse(momentumItems, DEFAULT_WEIGHTS);
  const momentumBySymbol = Object.fromEntries(
    momentumDefault.rows.map((r) => [r.symbol, r]),
  );
  const portfolio13w = portfolioRet13w(momentumItems);

  // Whole-portfolio revaluation at Yahoo extended-hours prices (pre-market,
  // after-market, the night session, or a closed market carrying the
  // after-market close); null only during regular trading hours. Shared
  // 60s quote cache. The
  // per-minute snapshot recording chains behind it inside one closure, so
  // the whole strand runs concurrently with the ETF quote fetch kicked off
  // just below; the hover-graph reads it joins were started before the main
  // pass (see the early strands above). Recording runs in-render (not after()) because the
  // Supabase client may touch the request's cookies, which are off-limits
  // post-response; the RPC buckets to the minute and first-write-wins, so
  // repeated renders cost one cheap no-op insert (the minutely cron is the
  // main writer — renders only fill minutes it missed). Extended windows record
  // the extended %, regular hours record the intraday day-change % for the
  // countdown chart.
  const extendedAndHistory = (async () => {
    const extendedPortfolio = await getExtendedPortfolio(holdings);
    // During regular hours the same fold rides live regular quotes instead
    // — the Sheet's GOOGLEFINANCE runs ~15-20 min behind the market.
    const regularPortfolio = extendedPortfolio
      ? null
      : await getRegularPortfolio(holdings);
    let extendedHistory: SessionHistoryPoint[] = [];
    let regularHistory: SessionHistoryPoint[] = [];
    // Past weeks of momentum scores, for the buy ticket's hysteresis replay.
    let momentumWeeks: WeekScores[] = [];
    const histSupabase = await histSupabasePromise;
    if (histSupabase) {
      const record = extendedPortfolio
        ? extendedPortfolio.mode !== "closed"
          ? recordSessionSnapshot(histSupabase, extendedPortfolio.mode, extendedPortfolio.changePct)
          : Promise.resolve()
        : regularPortfolio
          ? recordSessionSnapshot(histSupabase, "regular", regularPortfolio.changePct)
          : Promise.resolve();
      // The weekly snapshot rides along on the same client: the RPC is
      // admin-gated and first-write-wins, so a non-admin render is a rejected
      // no-op and every later admin render this week is a cheap conflict.
      const recordWeek = recordMomentumWeek(histSupabase, momentumDefault.rows, {
        factorsComplete: spyRefs.ret13w != null,
      });
      // The early fetch is reused when it read the same recorded session
      // the fold settled on (closed charts the last after-market).
      [extendedHistory, regularHistory, momentumWeeks] = await Promise.all([
        extendedPortfolio
          ? speculativeExtHistory &&
            sessionAtStart &&
            historyModeFor(sessionAtStart) === historyModeFor(extendedPortfolio.mode)
            ? speculativeExtHistory
            : getExtendedHistory(histSupabase, extendedPortfolio.mode)
          : Promise.resolve([] as SessionHistoryPoint[]),
        regularHistoryPromise,
        momentumWeeksPromise,
        record.catch(() => undefined),
        recordWeek.catch(() => undefined),
      ]);
    }
    return {
      extendedPortfolio,
      regularPortfolio,
      extendedHistory,
      regularHistory,
      momentumWeeks,
    };
  })();

  // Personal ETF desk quotes (SPY/IBIT/GLDM/SIVR + ledger symbols) — started
  // here so the Yahoo round-trip overlaps the extended-portfolio/history
  // strand above; awaited further down where the positions are built.
  // getAssetQuotes never rejects ({} on failure), so firing early is safe.
  const assetQuotesPromise = getAssetQuotes([
    ...PURCHASABLE_ASSETS.map((a) => a.symbol),
    ...assetTxs.map((t) => t.symbol),
  ]);

  const {
    extendedPortfolio,
    regularPortfolio,
    extendedHistory,
    regularHistory,
    momentumWeeks,
  } = await extendedAndHistory;
  const rewardState = await rewardStatePromise;
  const minuteSeries = await minuteSeriesPromise;

  // This period's ticket. Sector data rides along for the advised set's
  // diversification cap (sectors are a property of the instrument, so the
  // live map stands in for history too).
  //
  // Weekly: the live board stands in for the current week only until its
  // snapshot lands (stored wins — see withCurrentWeek). Monthly: the fold
  // reads STORED completed months only — the running month changes with every
  // snapshot, and mid-month advice flapping is what the cadence exists to
  // avoid; live scores still order the picks and price the amounts.
  const sectorOf = Object.fromEntries(
    momentumDefault.rows.map((r) => [r.symbol, r.sector]),
  );
  const ticketPeriods =
    purchaseCadence === "monthly"
      ? aggregateMonthlyPeriods(momentumWeeks, currentBakuMonthKey())
      : withCurrentWeek(
          momentumWeeks,
          momentumDefault.rows,
          currentBakuWeekStart(),
        );
  const advice = resolveAdvised(ticketPeriods, {
    cadence: purchaseCadence,
    sectorOf,
  });
  // Sell side: P&L context comes from the sheet's average purchase price
  // (totalPnlUsd is AZN-denominated despite its name — see lib/sheets.ts);
  // keys match the momentum rows' normalized symbols.
  const pnlOf = Object.fromEntries(
    holdings
      .filter((h) => !h.isCash)
      .map((h) => [
        (h.symbol || h.name).trim().toUpperCase(),
        { plPct: h.changePct, plAzn: h.totalPnlUsd },
      ]),
  );
  const sellState = resolveSellSignals(ticketPeriods, momentumDefault.rows, {
    cadence: purchaseCadence,
    pnlOf,
  });
  // Confirmed SAT holdings are barred from this period's buys.
  const ticket = buildTicket(
    momentumDefault.rows,
    weeklyBudgetAzn,
    advice,
    undefined,
    sellState.confirmed,
  );

  const dateLabel = formatBakuDate(new Date());

  if (!holder) {
    // Zero holders can only mean the Sheet fetch itself came back empty
    // (a transient Google API failure on a cold cache) — the fund always
    // has holders. Show a self-healing "loading" state for that case;
    // "Sahiblik tapılmadı" is reserved for a genuinely unlinked account,
    // judged against real sheet data.
    const sheetUnavailable = fund.holders.length === 0;
    return (
      <main className="px-6">
        <Header dateLabel={dateLabel} settings={showSettings} />
        <div className="mx-auto max-w-5xl py-16 text-center">
          {sheetUnavailable ? (
            <>
              <h2 className="mb-2 text-lg font-semibold text-black dark:text-white/90">
                Məlumatlar yüklənir…
              </h2>
              <p className="text-sm text-black/55 dark:text-white/60">
                Fond məlumatlarına müvəqqəti çatmaq mümkün olmadı. Səhifə bir
                neçə saniyəyə özü yenilənəcək.
              </p>
              <AutoRetry />
            </>
          ) : (
            <>
              <h2 className="mb-2 text-lg font-semibold text-black dark:text-white/90">
                Sahiblik tapılmadı
              </h2>
              <p className="text-sm text-black/55 dark:text-white/60">
                Hesabınız ({user.email}) hələ heç bir sahibə bağlanmayıb.
              </p>
            </>
          )}
        </div>
      </main>
    );
  }

  // Live balance = Google Sheet opening units + net settled market trades.
  const effectiveUnits = marketState.effectiveUnits;
  const mergedTransactions = [...transactions, ...marketState.marketTransactions];

  const perf = computeHolderPerformance(
    holder.name,
    mergedTransactions,
    fund.unitPrice,
    effectiveUnits,
  );
  const periodChanges = computePeriodChanges(fund.unitPrice, priceHistory);
  // The last recorded close — see dayChangeReference's own note.
  const previousPricePoint = dayChangeReference(priceHistory);
  // The İRF tile's day change: unit price vs the last recorded price point —
  // the same reference the personal day-change figure uses.
  const unitDayPct =
    previousPricePoint && previousPricePoint.price > 0
      ? fund.unitPrice / previousPricePoint.price - 1
      : null;
  // Unit-price deltas for the chart card's price-mode headline: day vs the
  // last recorded point, and the 3-month move (İsmayıl's pick over an
  // all-time figure) from the same reference computePeriodChanges uses.
  const unitDayChange = previousPricePoint
    ? fund.unitPrice - previousPricePoint.price
    : null;
  const unit3mChange =
    periodChanges.m3.pastPrice != null
      ? fund.unitPrice - periodChanges.m3.pastPrice
      : null;
  const holdingValue = fund.unitPrice * effectiveUnits;
  const holdingPnl =
    perf.avgBuyPrice != null ? perf.pnlAzn : null;
  const dayChange = previousPricePoint
    ? computeHoldingDeltaSince(
        holder.name,
        mergedTransactions,
        effectiveUnits,
        fund.unitPrice,
        previousPricePoint.price,
        new Date(previousPricePoint.recordedAt),
      )
    : null;

  // Per-user holding value over time: units_held_at_T × unit_price_at_T
  const chartData = computeHolderValueHistory(
    holder.name,
    mergedTransactions,
    priceHistory,
  );

  // The holder's own buys/sells, for the chart's ▲/▼ markers — same name
  // normalization the value history uses.
  const normName = (s: string) =>
    s.trim().toLocaleLowerCase("az-AZ").replace(/\s+/g, " ");
  // Dates are normalized to ISO server-side (day-first sheet formats
  // included); a row whose date can't be read gets no marker rather than a
  // guessed position. Each sale also carries its REALIZED profit or loss —
  // sale price against the running average cost at that moment, the same
  // average-cost accounting computeHolderPerformance uses — for the
  // marker's tooltip.
  const mineTxByDate = mergedTransactions
    .filter((t) => normName(t.holderName) === normName(holder.name))
    .flatMap((t) => {
      const ms = parseSheetDateMs(t.date);
      return ms == null ? [] : [{ t, ms }];
    })
    .sort((a, b) => a.ms - b.ms);
  let runUnits = 0;
  let runCostAzn = 0;
  const chartEvents = mineTxByDate.map(({ t, ms }) => {
    let realizedAzn: number | null = null;
    if (t.units >= 0) {
      runUnits += t.units;
      runCostAzn += t.units * t.price;
    } else {
      const sellUnits = Math.min(-t.units, runUnits);
      const avg = runUnits > 0 ? runCostAzn / runUnits : t.price;
      realizedAzn = sellUnits * (t.price - avg);
      runCostAzn -= avg * sellUnits;
      runUnits -= sellUnits;
    }
    return { date: new Date(ms).toISOString(), units: t.units, realizedAzn };
  });

  // A holder with an ETF ledger but no İRF transactions still deserves the
  // Tarixçə series: with no İRF points to ride on, the NAV-recording dates
  // serve as the date grid and the İRF slice is simply zero. (A holder WITH
  // İRF transactions gets the grid from computeHolderValueHistory, which
  // emits zero-unit points too.)
  const holderHasAssetRows = assetTxs.some(
    (t) => normName(t.holderName) === normName(holder.name),
  );
  const chartGrid =
    chartData.length === 0 && holderHasAssetRows
      ? priceHistory.map((p) => ({
          label: p.label,
          value: 0,
          invested: 0,
          date: p.recordedAt,
        }))
      : chartData;

  // Unit-price series for the chart's "1 payın qiyməti" mode — same public
  // price every holder sees.
  const priceChartData = priceHistory.map((p) => ({
    label: p.label,
    value: p.price,
    date: p.recordedAt,
  }));

  // Whole-fund view, available to every signed-in holder. The mode is encoded
  // in the URL (?view=fund) so the server renders the correct dataset.
  const fundView = sp?.view === "fund";

  // The extended-hours ₼ delta is fund-wide; in the personal view it scales
  // to the viewer's slice (their units / total units) so a 2-pay holder sees
  // their own few manats, not the whole fund's swing. The % stays fund-wide —
  // every pay moves by the same percentage.
  const holderShare = fund.totalUnits > 0 ? effectiveUnits / fund.totalUnits : 0;
  const badgePortfolio = extendedPortfolio
    ? fundView
      ? extendedPortfolio
      : { ...extendedPortfolio, deltaAzn: extendedPortfolio.deltaAzn * holderShare }
    : null;
  // İRF pay price at extended prices: the sheet's own price plus the
  // session's fund-wide ₼ move spread over all units. NEVER re-derive the
  // level from totalCapital — the sheet computes the pay price on NET
  // capital (the fund carries bank debt), so totalCapital/totalUnits sits
  // ~20% above the real price.
  const unitPriceExtAzn =
    extendedPortfolio && fund.totalUnits > 0
      ? fund.unitPrice + extendedPortfolio.deltaAzn / fund.totalUnits
      : null;
  // 24/7 headline figures: the live session's ₼ move folds into the
  // headline trio itself — sərmayənin dəyəri, fondun dəyəri, 1 payın
  // qiyməti. Outside regular hours that's the extended fold the Gecə/
  // Premarket badge explains (weekends and holidays ride the persisted
  // after-market close); during regular hours it's the live regular delta
  // vs the Sheet's own prices, covering GOOGLEFINANCE's ~15-20 min lag.
  // Both deltas measure against the Sheet's prices, so sheet + delta is a
  // real valuation and nothing ever double-counts.
  const liveDeltaFundAzn =
    extendedPortfolio?.deltaAzn ?? regularPortfolio?.deltaAzn ?? 0;
  const liveDeltaMineAzn = liveDeltaFundAzn * holderShare;
  const unitPriceLiveAzn =
    fund.totalUnits > 0
      ? fund.unitPrice + liveDeltaFundAzn / fund.totalUnits
      : fund.unitPrice;
  const unitLiveDeltaAzn = unitPriceLiveAzn - fund.unitPrice;
  // Which session is on right now — the badge placeholder and the session
  // glyphs read this even when the fold itself came back empty.
  const sessionNow = currentUsSession();
  const unitDayPctLive =
    previousPricePoint && previousPricePoint.price > 0
      ? unitPriceLiveAzn / previousPricePoint.price - 1
      : null;
  // Shift a change figure by the extended delta; a null DAY change only
  // becomes a number when the session actually moved something, while a
  // null P&L stays null — a bare session delta is not a total P&L.
  const withExt = (base: number | null, delta: number): number | null =>
    base != null ? base + delta : delta !== 0 ? delta : null;
  const withExtPnl = (base: number | null, delta: number): number | null =>
    base != null ? base + delta : null;
  // Fund-wide hero figures, computed on the same basis as the "Ümumi dəyəri"
  // tile below so the headline and the tile always agree.
  const totalCostBasis = holdings.reduce((s, h) => s + h.costBasisAzn, 0);
  const fundTotalChange = fund.totalCapital - totalCostBasis;
  const hasFundDayData = holdings.some((h) => h.dayChangeUsd != null);
  const fundDayChange = hasFundDayData
    ? holdings.reduce((s, h) => s + (h.dayChangeUsd ?? 0), 0)
    : null;
  // The fund's day figure under the two labels: during regular hours
  // "bu gün" = Watchlist col F + the live delta; in extended windows
  // "son bağlanışdan" means the session's own move — col F still carries
  // the FINISHED session's full change (which the last-close reference
  // already covers), so stacking both would span two closes in one label.
  const fundDayLiveAzn = sessionNow
    ? liveDeltaFundAzn !== 0
      ? liveDeltaFundAzn
      : null
    : withExt(fundDayChange, liveDeltaFundAzn);
  const fundDayLiveBase = sessionNow ? null : fundDayChange;

  // Personal ETF desk: the viewer's positions from the Aktivlər ledger,
  // valued at live ETF quotes (SPY/IBIT/GLDM/SIVR — what holders actually
  // buy, unlike the tiles' headline indices), plus per-tile info for the
  // strip's expandable panels. The quote fetch has been in flight since
  // before the history await above.
  const assetQuotes = await assetQuotesPromise;
  const assetPositions = buildAssetPositions(holder.name, assetTxs, assetQuotes);
  // One parallel round for the remaining history series: the Aktivlərim row
  // sparklines (Günlük / Yarımillik / İllik per held ETF), the fund view's
  // per-holding Fond Portfeli sparklines, and the chart card's ETF value
  // overlay — previously three serial awaits.
  const [assetRowSparks, fondSparks, assetOverlay] = await Promise.all([
    // Aktivlərim lives in the personal view only.
    !fundView && assetPositions.length > 0
      ? getAssetRowSparks(assetPositions.map((p) => p.symbol))
      : Promise.resolve({} as Record<string, RowSparkSet>),
    // Fond Portfeli row sparklines — fund view only, one cached year of
    // closes per non-cash holding, plus five years for the drill-down
    // chart's 5 İL window. The Günlük curves are the ticker strip's
    // holdings sparks, already fetched above — no extra calls.
    fundView && holdings.length > 0
      ? holdingsTickerPromise.then((holdingsTicker) =>
          getAssetRowSparks(
            holdings
              .filter((h) => !h.isCash && isTickerSymbol(h.symbol))
              .map((h) => h.symbol),
            Object.fromEntries(holdingsTicker.map((q) => [q.label, q.spark])),
            true,
          ),
        )
      : Promise.resolve({} as Record<string, RowSparkSet>),
    assetPositions.length > 0
      ? getAssetValueOverlay(
          holder.name,
          assetTxs,
          chartGrid.map((p) => p.date.slice(0, 10)),
        )
      : Promise.resolve(null),
  ]);
  // The İRF row's sparkline windows: Günlük is the latest session of the
  // minutely pay-price snapshots (day tier, week tier when the last move is
  // older — weekends, the overnight gap), the longer two the recorded
  // daily prices.
  const irfRowSparks: RowSparkSet = {
    day: minuteSeries
      ? latestSessionSpark([minuteSeries.day.price, minuteSeries.week.price])
      : undefined,
    ...dailySparkWindows(
      priceHistory.map((p) => ({ t: p.recordedAt, v: p.price })),
      Date.now(),
    ),
  };
  // Fund view: every holder's ETF book for the Digər Aktivlər Sahibləri
  // card (separate from Pay sahibləri — these sit outside the fund).
  const assetHolders = fundView
    ? buildAssetHolderSummaries(assetTxs, assetQuotes)
    : [];
  // Günün icmalı (fund view): the day's best and worst holding by daily %
  // move — everything else the card needs is already on hand for the hero.
  // Bonds and deposits are left out: a day of interest is not a market move.
  const dayMovers = holdings.filter(
    (h) =>
      !h.isCash &&
      h.dayChangePct != null &&
      !isBondSector(h.sector) &&
      !isDepositSector(h.sector),
  );
  const bestMover =
    fundView && dayMovers.length > 0
      ? dayMovers.reduce((a, b) => (b.dayChangePct! > a.dayChangePct! ? b : a))
      : null;
  const worstMover =
    fundView && dayMovers.length > 1
      ? dayMovers.reduce((a, b) => (b.dayChangePct! < a.dayChangePct! ? b : a))
      : null;
  const positionBySymbol = Object.fromEntries(
    assetPositions.map((p) => [p.symbol, p]),
  );
  const tileAssets = Object.fromEntries(
    PURCHASABLE_ASSETS.map((a) => {
      const q = assetQuotes[a.symbol];
      const pos = positionBySymbol[a.symbol];
      // Session price first — the panel's figures breathe with the rows.
      const livePriceUsd = q?.extPriceUsd ?? q?.priceUsd ?? null;
      return [
        a.key,
        {
          symbol: a.symbol,
          priceUsd: livePriceUsd,
          dayChangePct:
            livePriceUsd != null && q?.prevCloseUsd != null && q.prevCloseUsd > 0
              ? livePriceUsd / q.prevCloseUsd - 1
              : null,
          units: pos?.units ?? 0,
          valueAzn: pos?.valueAzn ?? null,
        },
      ];
    }),
  );

  // The combined personal book for the Tarixçə card: İRF holding plus the
  // ETF positions, and the chart series with the ETF book's value added at
  // each plotted date — so the headline, the plotted line and Aktivlərim's
  // total always describe the same number. With no ETF rows everything
  // degrades to the plain İRF figures.
  const etfValueNow = assetPositions.reduce((s, p) => s + (p.valueAzn ?? 0), 0);
  const etfDayAzn = assetPositions.reduce(
    (s, p) => s + (p.dayChangeAzn ?? 0),
    0,
  );
  const etfPnlAzn = assetPositions.reduce(
    (s, p) => s + (p.totalPnlAzn ?? 0),
    0,
  );
  const mergedBook = assetOverlay
    ? chartGrid.map((p) => {
        const o = assetOverlay[p.date.slice(0, 10)];
        return o
          ? {
              ...p,
              value: p.value + o.valueAzn,
              invested: Math.max(0, p.invested + o.investedAzn),
              // The ETF book's own slices at this date — the chart tooltip
              // decomposes both Dəyər and Maya dəyəri into İRF / Digər
              // aktivlər rows from these.
              other: o.valueAzn,
              otherInvested: Math.max(0, o.investedAzn),
            }
          : { ...p, other: 0, otherInvested: 0 };
      })
    : chartGrid;
  // Zero-value edges say nothing: leading zeros are days before the book
  // existed, trailing zeros a fully-exited one. Interior zeros stay — a real
  // "worth nothing" stretch between an İRF exit and the first ETF buy.
  let bookStart = 0;
  let bookEnd = mergedBook.length;
  while (bookStart < bookEnd && mergedBook[bookStart].value <= 0) bookStart += 1;
  while (bookEnd > bookStart && mergedBook[bookEnd - 1].value <= 0) bookEnd -= 1;
  const bookChartData =
    bookStart > 0 || bookEnd < mergedBook.length
      ? mergedBook.slice(bookStart, bookEnd)
      : mergedBook;
  const bookValue = holdingValue + etfValueNow;
  const bookDayChange =
    dayChange != null || assetPositions.some((p) => p.dayChangeAzn != null)
      ? (dayChange ?? 0) + etfDayAzn
      : null;
  const bookPnl =
    holdingPnl != null || assetPositions.some((p) => p.totalPnlAzn != null)
      ? (holdingPnl ?? 0) + etfPnlAzn
      : null;

  // The plotted line ends at the last recorded close while the headline
  // above breathes — a dashed "İndi" tail point reconciles them
  // (Yahoo-style). Appended only when there is an actual live read AND the
  // viewer still owns something — a fully-exited book's tail would plunge
  // to zero, resurrecting exactly the trailing-zero artifact the series
  // trim removes. The ETF slices are refreshed to their live values so the
  // tooltip's İRF / Digər aktivlər decomposition doesn't press the book's
  // whole move since the last close onto the İRF row.
  const hasLiveRead = extendedPortfolio != null || regularPortfolio != null;
  const nowIso = new Date().toISOString();
  const lastBook = bookChartData[bookChartData.length - 1];
  const etfBasisNow = assetPositions.reduce((s, p) => s + p.costBasisAzn, 0);
  const bookChartLive =
    hasLiveRead &&
    lastBook != null &&
    (effectiveUnits > 0 || assetPositions.length > 0)
      ? [
          ...bookChartData,
          {
            ...lastBook,
            label: "İndi",
            date: nowIso,
            value: bookValue + liveDeltaMineAzn,
            other: etfValueNow,
            otherInvested: etfBasisNow,
            invested:
              lastBook.invested != null
                ? Math.max(
                    0,
                    lastBook.invested -
                      ((lastBook as { otherInvested?: number }).otherInvested ??
                        0) +
                      etfBasisNow,
                  )
                : undefined,
            live: true,
          },
        ]
      : bookChartData;
  // The fine ranges (1G / 1H / 1 AY) plot minute snapshots, which record
  // only the total (and, once the RPC returns it, the ETF slice). Cost basis
  // moves only on trades, so each minute borrows Maya dəyəri — and its ETF
  // slice — from the latest daily book point at or before it (the live
  // point's basis past the last close), giving the tooltip the same
  // Dəyər / Maya dəyəri / Mənfəət rows on every range.
  const basisPoints = bookChartLive
    .filter((p) => p.invested != null)
    .map((p) => ({
      ts: new Date(p.date).getTime(),
      live: (p as { live?: boolean }).live === true,
      invested: p.invested as number,
      otherInvested: (p as { otherInvested?: number }).otherInvested,
    }))
    .filter((p) => Number.isFinite(p.ts));
  const recordedBasis = basisPoints.filter((p) => !p.live);
  const liveBasis = basisPoints.find((p) => p.live);
  const withBasis = (points: MinutePoint[]) =>
    recordedBasis.length === 0
      ? points
      : points.map((m) => {
          const t = new Date(m.date).getTime();
          let i = recordedBasis.length - 1;
          while (i > 0 && recordedBasis[i].ts > t) i -= 1;
          const b =
            i === recordedBasis.length - 1 && liveBasis && t > recordedBasis[i].ts
              ? liveBasis
              : recordedBasis[i];
          return {
            ...m,
            invested: b.invested,
            ...(m.other != null && b.otherInvested != null
              ? { otherInvested: b.otherInvested }
              : {}),
          };
        });

  const priceChartLive =
    hasLiveRead && priceChartData.length > 0
      ? [
          ...priceChartData,
          { label: "İndi", date: nowIso, value: unitPriceLiveAzn, live: true },
        ]
      : priceChartData;

  // The chart headline's right-edge cluster (sm+): the extended-hours badge
  // when a session is live — the hide-amounts eye lives in the page header
  // now. Personal view only; the fund view keeps the badge in its own row.
  // On phones the badge takes the `chartSession` line below instead.
  //
  // Both slots are FACTORIES, called once per headline (value and price
  // mode): one element object passed to two props is serialized once and
  // referenced from the second spot, and while the streamed ticker card
  // below is still pending that reference arrives lazily — React's dev
  // build then flags it as a keyless list child. Fresh elements per use
  // keep the payload plain.
  const chartActions = () => (
    <div className="flex items-center gap-2">
      {badgePortfolio ? (
        <ExtendedHoursBadge
          data={badgePortfolio}
          scope="personal"
          history={extendedHistory}
          align="right"
          extra={{
            baseValueAzn: holdingValue,
            unitPriceAzn: fund.unitPrice,
            unitPriceExtAzn,
          }}
        />
      ) : sessionNow ? (
        // The wall clock says a session is on but the fold came back empty
        // — name the state instead of silently dropping the chip while the
        // headline reverts.
        <ExtendedHoursPlaceholder mode={sessionNow} />
      ) : null}
    </div>
  );

  // Phones: the same badge on its own line under the chart headline
  // (ChartSummary's `session` slot), label and ₼ delta visible since the
  // line is all its own; the popover opens from the left edge there.
  const chartSession = () =>
    badgePortfolio ? (
      <ExtendedHoursBadge
        data={badgePortfolio}
        scope="personal"
        history={extendedHistory}
        align="left"
        detail="full"
        extra={{
          baseValueAzn: holdingValue,
          unitPriceAzn: fund.unitPrice,
          unitPriceExtAzn,
        }}
      />
    ) : sessionNow ? (
      <ExtendedHoursPlaceholder mode={sessionNow} />
    ) : null;


  // The header's account button and the viewer's own row in Pay sahibləri:
  // initials, and the Google profile picture when this login has one.
  const initials = initialsOf(holder.name);
  const metaAvatar = user.user_metadata?.avatar_url ?? user.user_metadata?.picture;
  const avatarUrl: string | null =
    typeof metaAvatar === "string" && metaAvatar.length > 0 ? metaAvatar : null;

  // The "Zəiflər" podium beside the buy ticket: the board's three lowest
  // momentum scores (lowest first).
  const weakest = [...momentumDefault.rows]
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
    .map((r) => ({
      symbol: r.symbol,
      name: r.name,
      sector: r.sector,
      score: r.score,
    }));

  // Fondun dəyər tarixçəsi, the long windows (3 AY … Bütün): the fund's
  // value at every recorded pay price — every holder's units at that date ×
  // the price. The sheet prices the pay on NET capital, so today's bank
  // debt is added back to land on the same gross figure the hero and the
  // minute tiers show. Rows whose date can't be read are left out.
  const fundDailyHistory = fundView
    ? (() => {
        const dated = transactions
          .map((t) => ({ units: t.units, ms: parseSheetDateMs(t.date) }))
          .filter((t): t is { units: number; ms: number } => t.ms != null)
          .sort((a, b) => a.ms - b.ms);
        const points = priceHistory
          .map((p) => ({ ...p, ms: new Date(p.recordedAt).getTime() }))
          .filter((p) => Number.isFinite(p.ms))
          .sort((a, b) => a.ms - b.ms);
        const out: { label: string; value: number; date: string }[] = [];
        let i = 0;
        let units = 0;
        for (const p of points) {
          while (i < dated.length && dated[i].ms <= p.ms) {
            units += dated[i].units;
            i += 1;
          }
          if (units <= 1e-9) continue;
          out.push({
            label: p.label,
            value: units * p.price + fund.debtCapital,
            date: p.recordedAt,
          });
        }
        return out;
      })()
    : [];

  return (
    <PrivacyProvider initialHidden={amountsHidden}>
    <main className="px-4 pb-10 sm:px-6 lg:pb-24">
      <Header
        dateLabel={dateLabel}
        fundView={fundView}
        privacy
        initials={initials}
        settings={showSettings}
      />

      {/* The 3-5s ticker: subscribed figures retick between full refreshes.
          initial carries the render-time delta, so hydration matches. */}
      <LivePricingProvider
        initial={{
          deltaAzn: liveDeltaFundAzn,
          mode: extendedPortfolio?.mode ?? null,
          asOfMs: extendedPortfolio?.asOfMs ?? null,
        }}
      >
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        {/* Greeting. On phones the live strip rides under it — one line that
            glides, expanding into the tiles card (İsmayıl's "125"). From lg
            up there is no strip: the Bazar rail card beside the statement
            plays that role. The view switch lives in the header's tabs and
            the glass dock. */}
        <MotionSection id="icmal" className="flex flex-col gap-5">
          <Greeting holderName={holder.name} />
          {fundView ? null : (
            <div className="lg:hidden">
              <TickerSlot
                tickers={tickersPromise}
                render={(marketTicker, holdingsTicker) => (
                  <MarketTickerStrip
                    quotes={marketTicker}
                    holdingQuotes={holdingsTicker}
                    irf={{
                      priceAzn: unitPriceLiveAzn,
                      changePct: unitDayPctLive,
                      sessionMode: extendedPortfolio?.mode ?? null,
                      live: {
                        basePriceAzn: fund.unitPrice,
                        prevCloseAzn: previousPricePoint?.price ?? null,
                        totalUnits: fund.totalUnits,
                      },
                      // Unit-price history stands in for an intraday line — the
                      // pay reprices daily, so its "movement" is the last stretch
                      // of recorded prices. The live tail point rides along, so
                      // the glowing line ends at the price the tile displays.
                      spark: priceChartLive.slice(-30).map((p) => p.value),
                    }}
                    assets={tileAssets}
                    showBuyHint={!isAdmin}
                    statusRow={
                      <div className="flex flex-wrap items-center gap-2">
                        <MarketCountdown history={regularHistory} />
                      </div>
                    }
                  />
                )}
              />
            </div>
          )}
        </MotionSection>

        {fundView ? (
          <>
            {/* Fund hero grid. Desktop: the figure with its status chips and
                Günün icmalı under it in the left two-thirds, Pay sahibləri on
                the right. Phones stack them in that order. The value chart
                closes the page (İsmayıl, 2026-12: no graph up front on every
                screen). */}
            <MotionSection
              delay={0.05}
              className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:items-start"
            >
              <div className="flex flex-col gap-5 lg:col-span-2 lg:col-start-1 lg:row-start-1">
                <HeroPrice
                  variant="fund"
                  showGreeting={false}
                  holderName={holder.name}
                  value={fund.totalCapital + liveDeltaFundAzn}
                  dayChange={fundDayLiveAzn}
                  totalChange={fundTotalChange + liveDeltaFundAzn}
                  sessionMode={extendedPortfolio?.mode ?? null}
                  live={{
                    baseValue: fund.totalCapital,
                    baseDay: fundDayLiveBase,
                    baseTotal: fundTotalChange,
                    scale: 1,
                  }}
                />
                {/* Market status + extended-hours badge, below the figure —
                    this view has no ticker card or chart card to carry them.
                    compact: the narrow column can't fit the full wording even
                    on desktop. */}
                <div className="flex flex-wrap items-center gap-2">
                  <MarketCountdown history={regularHistory} compact />
                  {badgePortfolio ? (
                    <ExtendedHoursBadge
                      data={badgePortfolio}
                      scope="fund"
                      history={extendedHistory}
                      extra={{
                        baseValueAzn: fund.totalCapital,
                        unitPriceAzn: fund.unitPrice,
                        unitPriceExtAzn,
                      }}
                    />
                  ) : sessionNow ? (
                    <ExtendedHoursPlaceholder mode={sessionNow} />
                  ) : null}
                </div>
              </div>
              {/* Günün icmalı — auto-written from the figures above, on the
                  news plate. */}
              <div className="lg:col-span-2 lg:col-start-1 lg:row-start-2">
                <DailySummaryCard
                  dateLabel={dateLabel}
                  valueAzn={fund.totalCapital + liveDeltaFundAzn}
                  dayAzn={fundDayLiveAzn}
                  sessionMode={extendedPortfolio?.mode ?? null}
                  best={
                    bestMover
                      ? { symbol: bestMover.symbol, pct: bestMover.dayChangePct! }
                      : null
                  }
                  worst={
                    worstMover
                      ? { symbol: worstMover.symbol, pct: worstMover.dayChangePct! }
                      : null
                  }
                />
              </div>
              <div className="lg:col-start-3 lg:row-span-2 lg:row-start-1">
                {/* Each holder's row carries their slice of the live delta
                    (delta distributes per pay, so percent-of-fund is the
                    right weight) — the rows keep summing to the hero. The
                    viewer's own row wears their Google picture. */}
                <ShareholdersList
                  holders={fund.holders.map((h) => ({
                    ...h,
                    valueAzn: h.valueAzn + liveDeltaFundAzn * h.percent,
                    avatarUrl:
                      normName(h.name) === normName(holder.name)
                        ? avatarUrl
                        : null,
                  }))}
                  assetHolders={assetHolders}
                />
              </div>
            </MotionSection>

            {/* The page is long: jump straight to a card. */}
            <nav
              aria-label="Bölmələr"
              className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0"
            >
              {[
                holdings.length > 0 && { id: "portfel", label: "Fond portfeli" },
                holdings.length > 0 && {
                  id: "siyaset",
                  label: "İnvestisiya siyasəti",
                },
                ticket.picks.length > 0 && { id: "bilet", label: "Alış bileti" },
                { id: "tarixce", label: "Dəyər tarixçəsi" },
              ].map((s) =>
                s ? (
                  <a
                    key={s.id}
                    href={`#${s.id}`}
                    className="inline-flex min-h-[32px] shrink-0 items-center rounded-full border border-black/10 px-3.5 text-[12px] font-medium text-black/70 transition hover:border-brand-green hover:text-brand-green-deep dark:border-white/15 dark:text-white/75 dark:hover:text-emerald-400"
                  >
                    {s.label}
                  </a>
                ) : null,
              )}
            </nav>

            {/* Fond portfeli — fund view only (İsmayıl's call: the personal
                view stays a personal statement; everything fund-wide lives
                under Ümumfond baxış). */}
            {holdings.length > 0 && (() => {
              // Group by sector, sort sectors by total value desc, stocks within
              // each sector by value desc. This ordering is shared by the pie
              // (so stocks sit inside their sector wedge), the list, and the
              // sector breakdown — colors line up across all three.
              const groups = new Map<string, typeof holdings>();
              for (const h of holdings) {
                const key = h.sector ?? "Naməlum";
                const arr = groups.get(key);
                if (arr) arr.push(h);
                else groups.set(key, [h]);
              }
              const sectorEntries = Array.from(groups.entries())
                .map(([sector, hs]) => {
                  const sorted = [...hs].sort(
                    (a, b) => b.valueAzn - a.valueAzn,
                  );
                  const total = sorted.reduce((s, h) => s + h.valueAzn, 0);
                  return { sector, holdings: sorted, total };
                })
                .sort((a, b) => b.total - a.total);

              const portfolioTotal = sectorEntries.reduce(
                (s, e) => s + e.total,
                0,
              );

              const colored: Array<{
                holding: (typeof holdings)[number];
                color: string;
              }> = [];
              for (const { sector, holdings: hs } of sectorEntries) {
                const base = sectorColor(sector);
                hs.forEach((h, idx) => {
                  const shade = mixWithWhite(base, Math.min(idx * 0.14, 0.55));
                  colored.push({ holding: h, color: shade });
                });
              }

              // The bond and deposit rows are one line each in the list but a
              // slice per bond and per deposit here.
              const stockSlices = colored.flatMap(({ holding, color }) => {
                const sector = holding.sector ?? "Naməlum";
                const parts =
                  holding.bonds?.map((lot) => ({
                    name: lot.name,
                    value: lot.position.valueAzn,
                  })) ??
                  holding.deposits?.lots.map((d) => ({
                    name: `${d.bank} · depozit`,
                    value: d.valueAzn,
                  }));
                if (!parts)
                  return [
                    {
                      name: holding.name,
                      value: holding.valueAzn,
                      fill: color,
                      sector,
                    },
                  ];
                return parts
                  .sort((a, b) => b.value - a.value)
                  .map((part, idx) => ({
                    ...part,
                    fill: mixWithWhite(color, Math.min(idx * 0.14, 0.55)),
                    sector,
                  }));
              });
              const sectorSlices = sectorEntries.map((e) => ({
                name: e.sector,
                value: e.total,
                fill: sectorColor(e.sector),
              }));
              // Sectors that should always appear in the breakdown even when
              // the fund currently holds nothing in them.
              const ALWAYS_SHOW_SECTORS = [
                "Səhiyyə",
                "Zəruri İstehlak",
                "Q.Zəruri İstehlak",
                "Enerji",
              ];
              const presentSectors = new Set(sectorEntries.map((e) => e.sector));
              const emptySectorRows = ALWAYS_SHOW_SECTORS.filter(
                (s) => !presentSectors.has(s),
              ).map((sector) => ({
                sector,
                valueAzn: 0,
                percent: 0,
                color: sectorColor(sector),
              }));
              const sectorRows = [
                ...sectorEntries.map((e) => ({
                  sector: e.sector,
                  valueAzn: e.total,
                  percent: portfolioTotal > 0 ? e.total / portfolioTotal : 0,
                  color: sectorColor(e.sector),
                })),
                ...emptySectorRows,
              ];

              return (
                <MotionSection id="portfel" delay={0.15} className="scroll-mt-24">
                  <div className="glass flex flex-col gap-4 p-4 sm:p-6">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="card-label">Fond portfeli</h2>
                      <RefreshButton />
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                      <div className="lg:col-span-2">
                        {/* Twelve rows open, the rest behind "Daha N mövqe" —
                            the list then balances the pie column beside it. */}
                        <AllocationList
                          items={[...colored]
                            .sort(
                              (a, b) => b.holding.valueAzn - a.holding.valueAzn,
                            )
                            .map(({ holding, color }) => ({
                              symbol: holding.symbol,
                              name: holding.name,
                              sector: holding.sector ?? "Naməlum",
                              sharesHeld: holding.sharesHeld,
                              priceUsd: holding.priceUsd,
                              avgPurchaseUsd: holding.avgPurchaseUsd,
                              valueAzn: holding.valueAzn,
                              percent: holding.percent,
                              changePct: holding.changePct,
                              dayChangePct: holding.dayChangePct,
                              dayChangeAzn: holding.dayChangeUsd,
                              totalPnlAzn: holding.totalPnlUsd,
                              isCash: holding.isCash,
                              color,
                              ...fundBondRow(holding.bonds),
                              isDeposit: isDepositSector(holding.sector),
                              deposits: holding.deposits,
                            }))}
                          extended={
                            extendedPortfolio
                              ? {
                                  mode: extendedPortfolio.mode,
                                  quotes: extendedPortfolio.perSymbol,
                                }
                              : null
                          }
                          momentum={
                            momentumDefault.rows.length > 0
                              ? momentumBySymbol
                              : undefined
                          }
                          sparks={fondSparks}
                          initialRows={12}
                        />
                      </div>
                      <div className="lg:col-span-1 flex flex-col gap-6">
                        {/* Sector pie, momentum strength, vs S&P 500, signals. */}
                        <PortfolioAnalysis
                          views={[
                            {
                              key: "pie",
                              label: "Bölgü",
                              content: (
                                <PortfolioPie
                                  sectors={sectorSlices}
                                  stocks={stockSlices}
                                />
                              ),
                            },
                            ...(momentumDefault.health != null
                              ? [
                                  {
                                    key: "health",
                                    label: "Güc",
                                    content: (
                                      <HealthGauge
                                        health={momentumDefault.health}
                                      />
                                    ),
                                  },
                                ]
                              : []),
                            ...(portfolio13w != null && spyRefs.ret13w != null
                              ? [
                                  {
                                    key: "alpha",
                                    label: "S&P",
                                    content: (
                                      <AlphaCompare
                                        portfolioRet={portfolio13w}
                                        spyRet={spyRefs.ret13w}
                                      />
                                    ),
                                  },
                                ]
                              : []),
                            {
                              key: "signals",
                              label: "Siqnal",
                              content: (
                                <MarketSignalsPanel
                                  report={policyReport}
                                  signals={marketSignals}
                                />
                              ),
                            },
                          ]}
                        />
                        <SectorBreakdown rows={sectorRows} />
                      </div>
                    </div>
                  </div>
                </MotionSection>
              );
            })()}

            {/* İnvestisiya siyasəti (sleeves vs the written policy) and Alış
                bileti side by side on desktop; their detail folds away. */}
            <div
              className={`grid grid-cols-1 gap-6 lg:items-start ${
                holdings.length > 0 && ticket.picks.length > 0
                  ? "lg:grid-cols-2"
                  : ""
              }`}
            >
              {holdings.length > 0 && (
                <MotionSection
                  id="siyaset"
                  delay={0.16}
                  className="min-w-0 scroll-mt-24"
                >
                  <InvestmentPolicyCard
                    report={policyReport}
                    signals={marketSignals}
                  />
                </MotionSection>
              )}
              {ticket.picks.length > 0 && (
                <MotionSection
                  id="bilet"
                  delay={0.17}
                  className="min-w-0 scroll-mt-24"
                >
                  <div className="glass p-4 sm:p-6">
                    <BuyTicketPodium
                      ticket={ticket}
                      sell={sellState}
                      canEdit={isAdmin}
                      weakest={weakest}
                    />
                  </div>
                </MotionSection>
              )}
            </div>

            {/* The fund's own value chart — the minutely snapshot series over
                the last day / week / month (exactly what the hero showed at
                every minute) plus the long windows from the recorded pay
                prices. */}
            <MotionSection id="tarixce" delay={0.18} className="scroll-mt-24">
              <FundValueChart
                tiers={
                  minuteSeries
                    ? {
                        day: minuteSeries.day.fund,
                        week: minuteSeries.week.fund,
                        month: minuteSeries.month.fund,
                      }
                    : { day: [], week: [], month: [] }
                }
                daily={fundDailyHistory}
              />
            </MotionSection>
          </>
        ) : (
          /* Personal view. Desktop: a main column (Tarixçə, Aktivlərim,
             Borclar, Xəbərlər) and a sticky right rail (the Bazar card,
             Gündəlik mükafat, the Google card). Phones: one column in
             İsmayıl's order — Tarixçə, Aktivlərim, Xəbərlər, Mükafat,
             Google, Borclar — which the two wrappers deliver by melting
             into the flex flow (display: contents) below lg, with Borclar
             ordered last. */
          <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-x-6">
            <div className="contents lg:flex lg:flex-col lg:gap-6">
              {/* The holding value lives inside the history chart card
                  (Yahoo's portfolio-performance composition). */}
              <MotionSection id="tarixce" delay={0.05} className="scroll-mt-24">
                <PerformanceChart
                  data={bookChartLive}
                  priceData={priceChartLive}
                  fineData={
                    minuteSeries
                      ? {
                          day: withBasis(minuteSeries.day.mine),
                          week: withBasis(minuteSeries.week.mine),
                          month: withBasis(minuteSeries.month.mine),
                        }
                      : undefined
                  }
                  finePrice={
                    minuteSeries
                      ? {
                          day: minuteSeries.day.price,
                          week: minuteSeries.week.price,
                          month: minuteSeries.month.price,
                        }
                      : undefined
                  }
                  sessionMode={extendedPortfolio?.mode ?? null}
                  events={chartEvents}
                  hero={
                    <ChartSummary
                      value={bookValue + liveDeltaMineAzn}
                      dayChange={withExt(bookDayChange, liveDeltaMineAzn)}
                      totalChange={withExtPnl(bookPnl, liveDeltaMineAzn)}
                      units={effectiveUnits}
                      avgBuyPrice={perf.avgBuyPrice}
                      sessionMode={extendedPortfolio?.mode ?? null}
                      live={{
                        baseValue: bookValue,
                        baseDay: bookDayChange,
                        baseTotal: bookPnl,
                        scale: holderShare,
                      }}
                      action={chartActions()}
                      session={chartSession()}
                    />
                  }
                  priceHero={
                    <ChartSummary
                      masked={false}
                      value={unitPriceLiveAzn}
                      dayChange={withExt(unitDayChange, unitLiveDeltaAzn)}
                      totalChange={withExtPnl(unit3mChange, unitLiveDeltaAzn)}
                      totalLabel="son 3 ayda"
                      units={effectiveUnits}
                      avgBuyPrice={perf.avgBuyPrice}
                      sessionMode={extendedPortfolio?.mode ?? null}
                      live={{
                        baseValue: fund.unitPrice,
                        baseDay: unitDayChange,
                        baseTotal: unit3mChange,
                        scale: fund.totalUnits > 0 ? 1 / fund.totalUnits : 0,
                      }}
                      action={chartActions()}
                      session={chartSession()}
                    />
                  }
                />
              </MotionSection>

              {/* Aktivlərim — the viewer's whole personal book: İRF pays
                  first, then ETF positions from the Aktivlər ledger. */}
              {(assetPositions.length > 0 || effectiveUnits > 0) && (
                <MotionSection id="aktivlerim" delay={0.08} className="scroll-mt-24">
                  <AssetHoldingsCard
                    positions={assetPositions}
                    irf={
                      effectiveUnits > 0
                        ? {
                            units: effectiveUnits,
                            avgBuyAzn: perf.avgBuyPrice,
                            priceAzn: unitPriceLiveAzn,
                            // Header-sum coherence: a row whose P&L cannot
                            // carry the delta (no cost basis) keeps the delta
                            // out of its value too.
                            valueAzn:
                              holdingValue +
                              (holdingPnl != null ? liveDeltaMineAzn : 0),
                            dayChangePct: unitDayPctLive,
                            dayChangeAzn: withExt(dayChange, liveDeltaMineAzn),
                            totalPnlAzn: withExtPnl(holdingPnl, liveDeltaMineAzn),
                            sparks: irfRowSparks,
                            sessionMode: extendedPortfolio?.mode ?? null,
                          }
                        : null
                    }
                    sparks={assetRowSparks}
                    showBuyHint={!isAdmin}
                  />
                </MotionSection>
              )}

              {/* Every deal behind the figures above, sold ones included. */}
              <MotionSection delay={0.09}>
                <Link
                  href="/bank/history"
                  className="glass flex min-h-[56px] items-center justify-between gap-3 px-4 py-3 transition hover:border-brand-green/40 sm:px-6"
                >
                  <span className="card-label">Əməliyyatlarım</span>
                  <span className="text-right text-[12px] text-black/55 dark:text-white/60">
                    bütün alış və satışlar <span aria-hidden>→</span>
                  </span>
                </Link>
              </MotionSection>

              {/* Debt panel — admin only; hide-able; last on phones. */}
              {isAdmin && debts.length > 0 && (
                <MotionSection
                  id="borclar"
                  delay={0.13}
                  className="order-last scroll-mt-24 lg:order-none"
                >
                  <DebtPanel
                    projections={computeDebtProjections(debts)}
                    schedule={computeDebtSchedule(debts)}
                  />
                </MotionSection>
              )}

              {/* Fondumuz haqqında xəbərlər. */}
              {(() => {
                const hasNews =
                  fundNews.fresh.length > 0 || fundNews.archive.length > 0;
                if (!canEditStrategy && !hasNews) return null;
                return (
                  <MotionSection id="xeberler" delay={0.1} className="scroll-mt-24">
                    <FundNewsCard
                      news={fundNews}
                      irf={{
                        priceAzn: unitPriceLiveAzn,
                        changePct: unitDayPctLive,
                        live: {
                          basePriceAzn: fund.unitPrice,
                          prevCloseAzn: previousPricePoint?.price ?? null,
                          totalUnits: fund.totalUnits,
                        },
                      }}
                      canPost={canEditStrategy}
                    />
                  </MotionSection>
                );
              })()}
            </div>

            <aside className="contents lg:sticky lg:top-24 lg:flex lg:flex-col lg:gap-5">
              {/* The market at a glance — desktop only; phones have the
                  strip under the greeting. */}
              <MotionSection delay={0.08} className="hidden lg:block">
                <TickerSlot
                  tickers={tickersPromise}
                  render={(marketTicker, holdingsTicker) => (
                    <MarketRailCard
                      quotes={marketTicker}
                      holdingQuotes={holdingsTicker}
                      irf={{
                        priceAzn: unitPriceLiveAzn,
                        changePct: unitDayPctLive,
                        live: {
                          basePriceAzn: fund.unitPrice,
                          prevCloseAzn: previousPricePoint?.price ?? null,
                          totalUnits: fund.totalUnits,
                        },
                        // Same stand-in as the phone strip's İRF tile: the last
                        // stretch of recorded pay prices, live tail included.
                        spark: priceChartLive.slice(-30).map((p) => p.value),
                      }}
                      status={<MarketCountdown history={regularHistory} compact />}
                      assets={tileAssets}
                      showBuyHint={!isAdmin}
                    />
                  )}
                />
              </MotionSection>
              {rewardState ? (
                <MotionSection delay={0.12}>
                  <DailyRewardCard state={rewardState} surface="glass" />
                </MotionSection>
              ) : null}
              {!hasGoogle ? (
                <MotionSection delay={0.14}>
                  <GoogleLinkBanner
                    returnTo="/dashboard"
                    status={googleStatus}
                    variant="card"
                  />
                </MotionSection>
              ) : null}
            </aside>
          </div>
        )}
      </div>
      </LivePricingProvider>
    </main>
    </PrivacyProvider>
  );
}
