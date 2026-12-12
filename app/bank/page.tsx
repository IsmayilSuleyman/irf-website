import Link from "next/link";
import {
  getBankAccountByName,
  getBankAccounts,
  monthlyDepositInterestAzn,
  type BankAccount,
} from "@/lib/bank";
import { getFundData, getHoldings } from "@/lib/sheets";
import {
  currentUsRegularSession,
  getLiveFundDelta,
} from "@/lib/extendedPortfolio";
import { dayChangeReference, getPriceHistory } from "@/lib/priceHistory";
import { getHolderMarketState } from "@/lib/holdings";
import { requireUserWithScope } from "@/lib/auth-guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { displayNameOf, formatBakuDate, initialsOf } from "@/lib/user";
import { getBankProductTerms } from "@/lib/bankTerms";
import { getBondFundingAzn, getMyBondHoldings } from "@/lib/bonds";
import { getAssetTransactions, getGoldHoldingRows } from "@/lib/sheets";
import { getAzerGoldPrices } from "@/lib/azergold";
import { buildGoldHoldings, priceGoldHoldings } from "@/lib/physicalGold";
import { goldLiveInitOf } from "@/lib/goldLive";
import { getGoldCloses, getGoldLiveQuote } from "@/lib/goldLiveServer";
import { PhysicalGoldCard } from "@/components/PhysicalGoldCard";
import {
  PURCHASABLE_ASSETS,
  buildAssetPositions,
  getAssetQuotes,
} from "@/lib/personalAssets";
import { loadBankWideData } from "@/lib/bankWideData";
import { getFounderMode } from "@/lib/founderMode";
import { isOwnerEmail } from "@/lib/fundSettings";
import { isSameHolder } from "@/lib/bankFounder";
import { FUND_PRINCIPAL_NAME } from "@/lib/holdings";
import { FounderHero } from "@/components/FounderHero";
import { FounderModeCard } from "@/components/FounderModeCard";
import { BankAssetsVault, type VaultInvite } from "@/components/BankAssetsVault";
import { MotionSection } from "@/components/MotionSection";
import { BankHeader } from "@/components/BankHeader";
import { BankViewToggle } from "@/components/BankViewToggle";
import { BankWideView } from "@/components/BankWideView";
import { BalanceHero } from "@/components/BalanceHero";
import { CreditPanel } from "@/components/CreditPanel";
import { DailyRewardAdminCard } from "@/components/DailyRewardAdminCard";
import {
  getDailyRewardState,
  getDailyRewardTotals,
  type DailyRewardHolderTotal,
} from "@/lib/dailyReward";
import { BankInterestAdminCard } from "@/components/BankInterestAdminCard";
import {
  accrueAndGetBankInterest,
  getBankInterestState,
  getBankInterestTotals,
  type BankInterestHolderTotal,
  type BankInterestState,
} from "@/lib/bankInterest";
import { CreditOfferBanner } from "@/components/CreditOfferBanner";
import { CreditOfferPanel } from "@/components/CreditOfferPanel";
import {
  getAllCreditOffers,
  getMyCreditOffer,
  normalizeHolderName,
  offerAmountAzn,
} from "@/lib/creditOffers";
import { DebtNoticePanel } from "@/components/DebtNoticePanel";
import { BroadcastPanel } from "@/components/BroadcastPanel";
import { PersonalDebtsCard } from "@/components/PersonalDebtsCard";
import { getMyPersonalDebts } from "@/lib/personalDebts";
import { listAppUsers, listRegistrations } from "@/lib/access";
import { AccessPanel } from "@/components/AccessPanel";
import { RegistrationsPanel } from "@/components/RegistrationsPanel";
import { GoogleLinkCard } from "@/components/GoogleLinkCard";
import { GoogleLinkBanner } from "@/components/GoogleLinkBanner";
import { parseGoogleLinkStatus } from "@/lib/googleLink";

export const dynamic = "force-dynamic";

/** fund_config.external_cap_pct via market_status — the access panel quotes
 *  it; null until the market is configured (or the migration applied). */
async function readExternalCapPct(
  supabase: NonNullable<Awaited<ReturnType<typeof createSupabaseServerClient>>>,
): Promise<number | null> {
  const { data } = await supabase.rpc("market_status");
  const raw = (data as { external_cap_pct?: unknown } | null)?.external_cap_pct;
  const v = Number(raw);
  return raw != null && Number.isFinite(v) ? v : null;
}

// Bank-app style quick actions: the bank's products/venues one tap away.
// Positioned right under the welcome line so primary navigation no longer
// hides at the bottom of the page. "Balansım" / "Kreditlərim" jump to the
// matching sections further down; the credit card only shows when the account
// actually has that product, while the balance card is always present because
// the balance hero always renders.
function QuickActions({
  hasDeposit,
  hasBonds,
  hasCredit,
  hasAssets,
  hasGold,
}: {
  hasDeposit: boolean;
  hasBonds: boolean;
  hasCredit: boolean;
  hasAssets: boolean;
  hasGold: boolean;
}) {
  // The balance hero always renders now, so its anchor is always a valid
  // target — the card follows the hero's own label rule.
  const depositOnly = hasDeposit && !hasBonds;
  const actions = [
    {
      href: "#depozitlerim",
      label: depositOnly ? "Depozitlərim" : "Balansım",
      desc: depositOnly
        ? "Depozit balansım və şərtləri"
        : "Depozit və istiqraz balansım",
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="12" cy="12" r="3.5" />
          <path d="M12 10.2v1.8l1.2 1.2" />
        </svg>
      ),
    },
    ...(hasCredit
      ? [
          {
            href: "#kreditlerim",
            label: "Kreditlərim",
            desc: "Kredit qalığı və ödəniş cədvəli",
            icon: (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="M3 10h18" />
                <path d="M7 15h4" />
              </svg>
            ),
          },
        ]
      : []),
    // Physical AzerGold pieces the holder keeps — only for those who own some.
    ...(hasGold
      ? [
          {
            href: "#qizilim",
            label: "Qızılım",
            desc: "Külçə və geri alış təklifimiz",
            icon: (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 5h6l2.4 4.5H6.6L9 5Z" />
                <path d="M6.5 12.5h11L20 18H4l2.5-5.5Z" />
              </svg>
            ),
          },
        ]
      : []),
    {
      href: "#xatirlatmalar",
      label: "Xatırlatmalar",
      desc: "Digər borclarının xatırlatması",
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 9a6 6 0 1 0-12 0c0 5-2 6-2 6h16s-2-1-2-6" />
          <path d="M10.3 19a2 2 0 0 0 3.4 0" />
        </svg>
      ),
    },
    {
      href: "/bonds",
      label: "İstiqrazlar",
      desc: "Kupon istiqrazları al və sat",
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="3" width="16" height="18" rx="2" />
          <path d="M8 7h8M8 11h8M8 15h4" />
          <circle cx="16" cy="16.5" r="1.6" />
        </svg>
      ),
    },
    {
      href: "/market",
      label: "Bazar",
      desc: "Fond paylarının alqı-satqısı",
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 4v16m0-16L3 8m4-4 4 4" />
          <path d="M17 20V4m0 16 4-4m-4 4-4-4" />
        </svg>
      ),
    },
    {
      href: "/ismayilbank",
      label: "Kalkulyator",
      desc: "Kredit və depozit şərtləri",
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="5" y="3" width="14" height="18" rx="2" />
          <path d="M9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01" />
        </svg>
      ),
    },
    // The vault: gold/silver/BTC/S&P bought through İsmayıl — stored at the
    // bank but never part of the deposit balance.
    ...(hasAssets
      ? [
          {
            href: "#aktivlerim",
            label: "Aktivlərim",
            desc: "Seyf: İRF payı, qızıl, BTC, S&P",
            icon: (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <circle cx="11" cy="12" r="3.2" />
                <path d="M11 10.4v1.6l1 1M17.5 8.5v7" />
              </svg>
            ),
          },
        ]
      : []),
  ];

  // Flex-wrap instead of a fixed grid so 3, 4 or 5 cards all fill the row.
  // Compact rows (tinted icon square + label/desc beside it) instead of the
  // old tall icon-on-top tiles — half the height, two per row on phones.
  return (
    <div className="mt-6 flex flex-wrap gap-2.5">
      {actions.map((a) => (
        <Link
          key={a.href}
          href={a.href}
          className="group flex min-w-[9rem] flex-1 basis-[calc(50%-0.625rem)] items-center gap-3 rounded-card border border-black/10 dark:border-white/10 bg-white/90 dark:bg-white/10 px-3.5 py-3 transition hover:-translate-y-0.5 hover:border-bank-blue/30 hover:shadow-sm sm:basis-0"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-bank-blue-soft dark:bg-bank-blue/15 text-bank-blue dark:text-blue-400">
            {a.icon}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-semibold tracking-[-0.01em] text-ink dark:text-white/90">
              {a.label}
            </span>
            <span className="hidden truncate text-[11px] text-black/45 dark:text-white/50 lg:block">
              {a.desc}
            </span>
          </span>
        </Link>
      ))}
    </div>
  );
}

export default async function BankPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  // Family or external member (lib/access.ts): an external member banks
  // here like anyone else but never sees the bank-wide view — every
  // depositor and borrower by name — or the links into the İRF portfolio.
  const { user, scope } = await requireUserWithScope("/bank");
  const sp = await searchParams;
  const supabase = await createSupabaseServerClient();
  const isFamily = scope === "family";
  // The header's account button (→ /portal) wears the viewer's initials.
  const viewerName = displayNameOf(user.user_metadata);
  const initials = viewerName ? initialsOf(viewerName) : null;
  // Self-service Google linking (GoogleLinkCard): which identities hang on
  // this login, and the outcome of the last /auth/callback round-trip.
  const identities = user.identities ?? [];
  const googleIdentity = identities.find((i) => i.provider === "google");
  const googleEmail =
    (googleIdentity?.identity_data?.email as string | undefined) ?? null;
  const canUnlinkGoogle = googleIdentity != null && identities.length > 1;
  const googleStatus = parseGoogleLinkStatus(sp.google);
  const googleCard = (
    <GoogleLinkCard
      googleEmail={googleEmail}
      canUnlink={canUnlinkGoogle}
      status={googleStatus}
    />
  );
  // Bank-wide transparency view, available to every family login. Encoded in
  // the URL (?view=bank) so the server renders the right dataset and the state
  // survives refreshes — mirrors FundViewToggle on /dashboard.
  const bankView = isFamily && sp?.view === "bank";
  const dateLabel = formatBakuDate(new Date());
  // Admin (is_fund_admin): the cabinet, debt notices — and the full
  // Supabase-side money-flow ledger (every holder's rows, not just own).
  // A promise, not an await: the personal view's main reads don't depend
  // on it, so they start in the same round trip, and every admin-only read
  // chains straight off the answer instead of waiting for the main pass.
  // An RPC failure reads as "not admin" — the cabinet fails closed.
  const isAdminPromise: Promise<boolean> = supabase
    ? Promise.resolve(supabase.rpc("is_fund_admin")).then(
        (r) => r.data === true,
        () => false,
      )
    : Promise.resolve(false);

  if (bankView) {
    const isAdmin = await isAdminPromise;
    const now = new Date();
    const data = await loadBankWideData(supabase, isAdmin, now);
    // Baku is fixed UTC+4 — manual math, no Intl (hydration rule).
    const baku = new Date(now.getTime() + 4 * 3_600_000);
    const updatedLabel = `Məlumat: bu gün ${String(baku.getUTCHours()).padStart(2, "0")}:${String(baku.getUTCMinutes()).padStart(2, "0")} (Bakı)`;
    const todayIso = baku.toISOString().slice(0, 10);
    return (
      <main className="min-h-screen bg-bank-section">
        <BankHeader
          dateLabel={dateLabel}
          isFamily={isFamily}
          initials={initials}
          settings={isAdmin}
        />
        <section className="mx-auto max-w-5xl px-6 py-10 sm:py-14">
          <div className="hidden justify-end sm:-mb-6 sm:flex">
            <BankViewToggle active={bankView} />
          </div>
          <MotionSection>
            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-bank-blue dark:text-blue-400">
                ÜMUMBANK BAXIŞI
              </p>
              <BankViewToggle active={bankView} compact className="sm:hidden" />
            </div>
          </MotionSection>
          <MotionSection delay={0.04}>
            <BankWideView
              aggregate={data.aggregate}
              projection={data.projection}
              bondObligations={data.bondObligations}
              health={data.health}
              trend={data.trend}
              unsettledAvailable={data.unsettledAvailable}
              updatedLabel={updatedLabel}
              flows={data.flows}
              flowsPartial={data.flowsPartial}
              founder={data.founder}
              todayIso={todayIso}
            />
          </MotionSection>
        </section>
      </main>
    );
  }

  const name = displayNameOf(user.user_metadata);
  const creditOfferPromise = getMyCreditOffer(name);
  // Admin-only reads — the cabinet's settlement totals, every credit
  // offer, the access panel's users + registrations and the share cap it
  // quotes — in ONE round as soon as is_fund_admin answers, concurrent with
  // the main pass below (they used to be four sequential rounds after it).
  // The cap is only shown next to the users list, so it is dropped when
  // that list is unavailable (external_members migration not applied).
  const adminPromise = isAdminPromise.then(async (admin) => {
    if (!admin || !supabase) {
      return {
        rewardTotals: [] as DailyRewardHolderTotal[],
        interestTotals: [] as BankInterestHolderTotal[],
        offers: [] as Awaited<ReturnType<typeof getAllCreditOffers>>,
        appUsersRaw: null as Awaited<ReturnType<typeof listAppUsers>>,
        registrations: [] as Awaited<ReturnType<typeof listRegistrations>>,
        externalCapPct: null as number | null,
      };
    }
    const [rewardTotals, interestTotals, offers, appUsersRaw, registrations, capPct] =
      await Promise.all([
        getDailyRewardTotals(supabase),
        getBankInterestTotals(supabase),
        getAllCreditOffers(),
        listAppUsers(supabase),
        listRegistrations(supabase),
        readExternalCapPct(supabase),
      ]);
    return {
      rewardTotals,
      interestTotals,
      offers,
      appUsersRaw,
      registrations,
      externalCapPct: appUsersRaw ? capPct : null,
    };
  });
  // Bank-wide inputs for the admin cabinet and the credit-offer banner —
  // every fetch is 60s-cached; they start once both gates have answered.
  const sharedPromise = Promise.all([isAdminPromise, creditOfferPromise]).then(
    ([admin, offer]) => {
      const wantsShared = admin || offer != null;
      return Promise.all([
        wantsShared ? getBankAccounts() : Promise.resolve([] as BankAccount[]),
        wantsShared ? getBondFundingAzn() : Promise.resolve(0),
        wantsShared ? getBankProductTerms() : Promise.resolve(null),
      ]);
    },
  );
  // Both strands are awaited only after the main pass; marking them handled
  // keeps a failure from surfacing as an unhandled rejection should that
  // pass throw first (the await below still receives it).
  adminPromise.catch(() => undefined);
  sharedPromise.catch(() => undefined);
  // Physical gold (Qızıl tab) — AzerGold's prices are fetched only for a
  // holder who actually owns a piece, chained straight off the sheet read.
  const goldPromise = name
    ? getGoldHoldingRows()
        .then(async (rows) => {
          const lines = buildGoldHoldings(name, rows);
          if (lines.length === 0) return null;
          // AzerGold and GLDM in parallel: our offer is AzerGold's midpoint
          // moved by GLDM since the close before AzerGold's table date.
          const [prices, closes, quote] = await Promise.all([
            getAzerGoldPrices(),
            getGoldCloses(),
            getGoldLiveQuote(),
          ]);
          return {
            lines: priceGoldHoldings(lines, prices),
            pricesDateIso: prices?.buybackDateIso ?? null,
            pricesAvailable: prices != null,
            live: prices
              ? goldLiveInitOf(closes, quote, prices.buybackDateIso)
              : null,
          };
        })
        .catch(() => null)
    : Promise.resolve(null);
  const [
    sheetAccount,
    bonds,
    creditOffer,
    allAssetTxs,
    fund,
    marketState,
    baseQuotes,
    fundHoldings,
    navHistory,
    isAdmin,
    founderMode,
    rewardState,
    personalDebts,
    gold,
  ] = await Promise.all([
    getBankAccountByName(name),
    getMyBondHoldings(),
    creditOfferPromise,
    getAssetTransactions(),
    // İRF joins the vault podium (with its own not-a-deposit note); a
    // sheet outage just leaves it off, never breaks the bank page.
    getFundData().catch(() => null),
    getHolderMarketState(name).catch(() => null),
    // The purchasable set is static, so its quotes join the first round;
    // only exotic held symbols (if any) need a follow-up fetch below.
    getAssetQuotes(PURCHASABLE_ASSETS.map((a) => a.symbol)),
    // The fund's stock book + NAV history: the podium's İRF value rides the
    // same 24/7 fold as the dashboard trio.
    getHoldings().catch(() => []),
    getPriceHistory().catch(() => []),
    isAdminPromise,
    // Təsisçi rejimi flag (30s-cached) — see isFounderHere below.
    getFounderMode(),
    // Today's Günlük mükafat claim state and the reminders card: both
    // depend on the viewer alone.
    supabase ? getDailyRewardState(supabase, user.id) : Promise.resolve(null),
    supabase ? getMyPersonalDebts(supabase) : Promise.resolve(null),
    goldPromise,
  ]);
  // Same live pricing the dashboard shows: sheet value + the current
  // session's delta, scaled to the holder's slice of the fund. Started
  // here, awaited with the interest round below.
  const liveDeltaPromise = getLiveFundDelta(fundHoldings);
  liveDeltaPromise.catch(() => undefined);

  // The vault: the holder's ETF book (gold/silver/BTC/S&P bought through
  // İsmayıl), valued live. Deliberately NEVER added to the deposit figure —
  // these sit in the bank's safe, outside the balance and outside lendable
  // funding.
  const myAssetSymbols = name
    ? [
        ...new Set(
          allAssetTxs
            .filter(
              (t) =>
                normalizeHolderName(t.holderName) === normalizeHolderName(name),
            )
            .map((t) => t.symbol),
        ),
      ]
    : [];
  // Quotes cover the whole purchasable set (fetched in the first round);
  // symbols held outside it are rare and merge in with one extra call.
  const extraSymbols = myAssetSymbols.filter((s) => !(s in baseQuotes));
  const assetQuotes =
    extraSymbols.length > 0
      ? { ...baseQuotes, ...(await getAssetQuotes(extraSymbols)) }
      : baseQuotes;
  const assetPositions = name
    ? buildAssetPositions(name, allAssetTxs, assetQuotes)
    : [];
  const ownedSymbols = new Set(assetPositions.map((p) => p.symbol));
  const unownedAssets: VaultInvite[] = PURCHASABLE_ASSETS.filter(
    (a) => !ownedSymbols.has(a.symbol),
  ).map((a) => {
    const q = assetQuotes[a.symbol];
    return {
      symbol: a.symbol,
      label: a.label,
      iconKey: a.key,
      dayChangePct:
        (q?.extPriceUsd ?? q?.priceUsd) != null &&
        q?.prevCloseUsd != null &&
        q.prevCloseUsd > 0
          ? (q.extPriceUsd ?? q.priceUsd)! / q.prevCloseUsd - 1
          : null,
    };
  });

  // Bonds are bought on /bonds without any bank-sheet row, so a bondholder can
  // legitimately have no row at all — nor can someone who only owns physical
  // gold (Qızıl tab). Fall back to a zero-deposit account for them —
  // otherwise what they hold would sit behind the "hesab tapılmadı" screen
  // below and they'd have no way to see it.
  const account: BankAccount | undefined =
    sheetAccount ??
    (bonds.totalUnits > 0 || gold != null
      ? {
          annualRatePct: null,
          depositedAzn: 0,
          maturityBonusAzn: null,
          maturityDate: null,
          monthlyPaymentAzn: null,
          name: name ?? "",
          netAzn: 0,
          nextPaymentDate: null,
          outstandingLoanAzn: 0,
          paymentSchedule: [],
          termMonths: null,
          updatedAt: null,
        }
      : undefined);

  // Təsisçi rejimi: when on, and this login IS the principal, the bank
  // stops being his depositor's account — no daily interest accrues to the
  // founder, and the founder hero replaces the balance hero below.
  const isFounderHere =
    founderMode && isAdmin && account != null && isSameHolder(account.name, FUND_PRINCIPAL_NAME);
  // The Sheet row differentiates the two deposit products: filled term
  // cells (rate / müddət) mean a TERM deposit governed by its own contract
  // — no daily accrual; empty ones mean the on-demand deposit earning the
  // standing daily 10% effective annual.
  const hasTermProduct =
    account != null &&
    ((account.termMonths != null && account.termMonths > 0) ||
      (account.annualRatePct != null && account.annualRatePct > 0));

  // The second (and last) round — everything that needed the account row
  // or the founder answer, joined by the strands started before the main
  // pass: the günlük faiz accrual (lazy — the RPC back-fills any missed
  // Baku days on this very render, so "everyday" needs no cron; term-deposit
  // accounts only READ leftover unsettled interest, never accrue), the
  // founder hero's bank-wide data, the live fund delta, the admin-only
  // reads and the shared credit-offer inputs. Everything degrades to "no
  // card" when the migrations aren't applied yet.
  const [
    interestState,
    founderData,
    liveDelta,
    {
      rewardTotals,
      interestTotals,
      offers: adminOffers,
      appUsersRaw,
      registrations,
      externalCapPct,
    },
    [sharedAccounts, sharedBondFundingAzn, sharedTerms],
  ] = await Promise.all([
    supabase && account
      ? hasTermProduct || isFounderHere
        ? getBankInterestState(supabase, user.id)
        : accrueAndGetBankInterest(
            supabase,
            user.id,
            account.name,
            account.depositedAzn,
          )
      : Promise.resolve(null as BankInterestState | null),
    // The founder's own hero needs the whole bank through the split — the
    // same loader the bank-wide view runs.
    isFounderHere
      ? loadBankWideData(supabase, isAdmin, new Date())
      : Promise.resolve(null),
    liveDeltaPromise,
    adminPromise,
    sharedPromise,
  ]);
  const irfShare =
    fund && marketState && fund.totalUnits > 0
      ? marketState.effectiveUnits / fund.totalUnits
      : 0;
  const irfValueAzn =
    fund && marketState
      ? fund.unitPrice * marketState.effectiveUnits +
        liveDelta.deltaAzn * irfShare
      : 0;
  const unitPriceLiveAzn =
    fund && fund.totalUnits > 0
      ? fund.unitPrice + liveDelta.deltaAzn / fund.totalUnits
      : (fund?.unitPrice ?? 0);
  const navRef = dayChangeReference(navHistory);
  const irfDayChangePct =
    fund && navRef && navRef.price > 0
      ? unitPriceLiveAzn / navRef.price - 1
      : null;

  // Baku is fixed UTC+4 — the card gets today's ISO from the server so the
  // relative-day pills hydrate identically.
  const bakuTodayIso = new Date(Date.now() + 4 * 3_600_000)
    .toISOString()
    .slice(0, 10);

  const adminAccounts = isAdmin ? sharedAccounts : [];
  const debtors = adminAccounts
    .filter((a) => a.outstandingLoanAzn > 0)
    .map((a) => ({ name: a.name, amount: a.outstandingLoanAzn }));
  const recipientNames = adminAccounts.map((a) => a.name);

  // The credit-offer banner: only for accounts with no active loan. The loan
  // check runs against the FULL account list and FAILS CLOSED — a Sheets
  // outage returns [] and would otherwise make every borrower look loan-free
  // (the personal `account` can also be the zero-loan bond fallback). A
  // percent offer resolves against live net liquidity; the product terms
  // supply the "faiz X%-dən başlayır" teaser.
  let offerEligible = false;
  let offerAzn = 0;
  let offerMinRatePct: number | null = null;
  if (creditOffer != null) {
    const allAccounts = sharedAccounts;
    const myRow = name
      ? allAccounts.find(
          (a) => normalizeHolderName(a.name) === normalizeHolderName(name),
        )
      : undefined;
    offerEligible =
      allAccounts.length > 0 && (myRow?.outstandingLoanAzn ?? 0) <= 0;
    if (offerEligible) {
      if (creditOffer.mode === "pct") {
        const deposits = allAccounts.reduce((s, a) => s + a.depositedAzn, 0);
        const loans = allAccounts.reduce((s, a) => s + a.outstandingLoanAzn, 0);
        offerAzn = offerAmountAzn(
          creditOffer,
          deposits + sharedBondFundingAzn - loans,
        );
      } else {
        offerAzn = offerAmountAzn(creditOffer, 0);
      }
      if (offerAzn > 0 && sharedTerms) {
        const rates = sharedTerms.credit
          .map((t) => t.annualRatePct)
          .filter((r) => r > 0);
        offerMinRatePct = rates.length > 0 ? Math.min(...rates) : null;
      }
    }
  }

  const productTerms = isAdmin ? sharedTerms : null;
  // The cabinet's access panel (users + registrations, fetched in the admin
  // strand): every auth user with the external flag, plus the share cap it
  // quotes. Absent until the external_members migration runs.
  // Pending /register logins have no name yet and are handled in their own
  // panel; keep them out of the family/external switch list.
  const pendingIds = new Set(registrations.map((r) => r.userId));
  const appUsers = appUsersRaw
    ? appUsersRaw.filter((u) => !pendingIds.has(u.userId))
    : null;
  const adminNetLiquidity = isAdmin
    ? adminAccounts.reduce((s, a) => s + a.depositedAzn - a.outstandingLoanAzn, 0) +
      sharedBondFundingAzn
    : 0;
  const adminMinRatePct = (() => {
    if (!productTerms) return null;
    const rates = productTerms.credit
      .map((t) => t.annualRatePct)
      .filter((r) => r > 0);
    return rates.length > 0 ? Math.min(...rates) : null;
  })();

  if (!account) {
    return (
      <main
        className="min-h-screen bg-bank-section"
        data-access-scope={isFamily ? undefined : "external"}
      >
        <BankHeader
          dateLabel={dateLabel}
          isFamily={isFamily}
          initials={initials}
          settings={isAdmin}
        />
        {isFamily ? (
          <div className="mx-auto flex max-w-5xl justify-end px-6 pt-6">
            <BankViewToggle active={bankView} />
          </div>
        ) : null}
        <section className="mx-auto max-w-[680px] px-5 py-20 text-center sm:py-28">
          <MotionSection>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-green dark:text-emerald-400">
              Hesab tapılmadı
            </p>
            <h1 className="mt-4 text-[clamp(1.9rem,3vw,2.5rem)] font-semibold leading-[1.05] tracking-[-0.03em] text-ink dark:text-white/90">
              Bu giriş hələ bank cədvəlinə bağlanmayıb
            </h1>
            <p className="mx-auto mt-4 max-w-md text-sm leading-6 text-black/55 dark:text-white/60">
              {user.email} hesabı üçün uyğun bank sətri tapılmadı.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-2 sm:flex-row">
              {isFamily ? (
                <Link
                  href="/portal"
                  className="inline-flex items-center justify-center rounded-xl border border-black/10 dark:border-white/15 bg-white dark:bg-white/10 px-5 py-3 text-sm font-medium text-black/70 dark:text-white/75 transition hover:border-bank-blue/30 hover:text-bank-blue dark:hover:text-blue-400"
                >
                  Portala qayıt
                </Link>
              ) : null}
              <Link
                href="/ismayilbank"
                className="inline-flex items-center justify-center rounded-xl bg-bank-blue px-5 py-3 text-sm font-medium text-white transition hover:bg-bank-blue-deep"
              >
                Kalkulyatora keç
              </Link>
            </div>
          </MotionSection>
          <MotionSection delay={0.08}>
            <div className="mt-10 text-left">{googleCard}</div>
          </MotionSection>
        </section>
      </main>
    );
  }

  // Unsettled daily rewards and accrued interest are money too — an account
  // holding only those is not "empty".
  const rewardAzn = rewardState?.available ? rewardState.unsettledAzn : 0;
  const interestAzn = interestState?.available ? interestState.unsettledAzn : 0;
  const interestTodayAzn = interestState?.available
    ? interestState.creditedTodayAzn
    : 0;
  const hasNoProducts =
    account.depositedAzn <= 0 &&
    rewardAzn <= 0 &&
    interestAzn <= 0 &&
    account.outstandingLoanAzn <= 0 &&
    bonds.totalUnits <= 0 &&
    gold == null &&
    account.paymentSchedule.length === 0;

  return (
    <main
      className="min-h-screen bg-bank-section"
      data-access-scope={isFamily ? undefined : "external"}
    >
      <BankHeader
        dateLabel={dateLabel}
        isFamily={isFamily}
        initials={initials}
        settings={isAdmin}
      />

      <section className="mx-auto max-w-5xl px-6 py-10 sm:py-14">
        <MotionSection>
          {/* The toggle lives inside the greeting row (not a negative-margin
              overlay) so it can never collide with the quick-actions cards. */}
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-bank-blue dark:text-blue-400">
              {isFounderHere ? "TƏSİSÇİ · " : "XOŞ GƏLDİN, "}
              {account.name}
            </p>
            {isFamily ? (
              <>
                <BankViewToggle active={bankView} compact className="sm:hidden" />
                <BankViewToggle active={bankView} className="hidden sm:inline-flex" />
              </>
            ) : null}
          </div>
        </MotionSection>

        {/* ── Personal credit offer — set per account in İsmayıl's cabinet.
            FIRST content block, straight after the greeting: for the loan-free
            accounts it targets, the offer is the page's main news, and the
            bank "speaks" in order — xoş gəldin → sizin üçün təklifimiz var →
            budur hesabınız. With no offer the layout is untouched. ── */}
        {offerEligible && offerAzn > 0 ? (
          <MotionSection delay={0.02}>
            <div className="mt-6">
              <CreditOfferBanner
                amountAzn={offerAzn}
                minRatePct={offerMinRatePct}
              />
            </div>
          </MotionSection>
        ) : null}

        {/* ── Google linking — same slot and shape as the offer above, for
            every approved login without a Google identity yet. ── */}
        {googleEmail == null ? (
          <MotionSection delay={0.025}>
            <div className="mt-6">
              <GoogleLinkBanner returnTo="/bank" status={googleStatus} tone="bank" />
            </div>
          </MotionSection>
        ) : null}

        <MotionSection delay={offerEligible && offerAzn > 0 ? 0.03 : 0.02}>
          <QuickActions
            hasDeposit={account.depositedAzn > 0}
            hasBonds={bonds.totalUnits > 0}
            hasCredit={account.outstandingLoanAzn > 0 || account.paymentSchedule.length > 0}
            hasAssets
            hasGold={gold != null}
          />
        </MotionSection>


        {/* ── Balance Section — Fund-hero style headline ──
            Total on top, deposit + bonds as its two legs underneath. Renders
            for every account, including one holding nothing: a plain 0,00 ₼ is
            an answer to "what do I have here", where an absent hero is not. */}
        <MotionSection delay={0.04}>
          <div id="depozitlerim" className="mt-8 scroll-mt-6">
            {founderData?.founder ? (
              <FounderHero founder={founderData.founder} />
            ) : (
            <BalanceHero
              depositedAzn={account.depositedAzn}
              rewardAzn={rewardAzn}
              interestAzn={interestAzn}
              interestTodayAzn={interestTodayAzn}
              termMonths={account.termMonths}
              annualRatePct={account.annualRatePct}
              maturityBonusAzn={account.maturityBonusAzn}
              maturityDate={account.maturityDate}
              depositMonthlyAzn={monthlyDepositInterestAzn(account)}
              bondValueAzn={bonds.nominalValueAzn}
              bondUnits={bonds.totalUnits}
              bondIssues={bonds.holdings.length}
              bondMonthlyAzn={bonds.monthlyCouponAzn}
            />
            )}
          </div>
        </MotionSection>

        {/* ── The vault: other assets, stored at the bank but OUTSIDE the
            balance above — the card itself says so. ── */}
        {/* Always renders: unowned assets show as podium invitations, so
            even an empty vault advertises what can be bought. */}
        <MotionSection delay={0.05}>
          <div id="aktivlerim" className="mt-8 scroll-mt-6">
            <BankAssetsVault
              positions={assetPositions}
              unowned={unownedAssets}
              irfValueAzn={irfValueAzn}
              irfDayChangePct={irfDayChangePct}
              sessionLive={liveDelta.mode != null}
            />
          </div>
        </MotionSection>

        {/* ── Empty state — sits under the 0,00 ₼ hero and explains it ── */}
        {hasNoProducts ? (
          <MotionSection delay={0.06}>
            <div className="mt-10 flex flex-col items-start">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-black/45 dark:text-white/50">
                Hələlik heç nə yoxdur
              </p>
              <p className="mt-3 max-w-sm text-sm leading-6 text-black/55 dark:text-white/60">
                Depozit və ya kredit məhsullarımızla tanış olmaq üçün kalkulyatora keç.
              </p>
              <Link
                href="/ismayilbank"
                className="mt-6 inline-flex items-center justify-center rounded-xl bg-bank-blue px-5 py-3 text-sm font-medium text-white transition hover:bg-bank-blue-deep"
              >
                Depozit və kredit şərtlərinə bax
              </Link>
            </div>
          </MotionSection>
        ) : null}

        {/* ── Credits Section — one card telling the whole story: remaining
            debt hero, highlighted next payment with countdown, per-payment
            progress segments and the schedule as a status-dot timeline. ── */}
        {account.outstandingLoanAzn > 0 ||
        account.paymentSchedule.length > 0 ? (
          <MotionSection delay={0.08}>
            <div id="kreditlerim" className="mt-10 scroll-mt-6">
              <CreditPanel
                outstandingAzn={account.outstandingLoanAzn}
                monthlyPaymentAzn={account.monthlyPaymentAzn}
                schedule={account.paymentSchedule}
                daily={account.dailyLoan ?? null}
              />
            </div>
          </MotionSection>
        ) : null}

        {/* ── Qızılım: physical AzerGold pieces the holder keeps, with
            İsmayılBank's buyback offer beside AzerGold's own. Sits right
            under the credits card. Only for holders listed on the Qızıl
            tab. ── */}
        {gold ? (
          <MotionSection delay={0.1}>
            <div id="qizilim" className="mt-10 scroll-mt-6">
              <PhysicalGoldCard
                lines={gold.lines}
                pricesDateIso={gold.pricesDateIso}
                pricesAvailable={gold.pricesAvailable}
                live={gold.live}
              />
            </div>
          </MotionSection>
        ) : null}

        {/* ── Personal debt reminders — the holder's own list, outside
            İsmayılBank. Renders whenever the table is reachable (empty
            state invites the first entry). ── */}
        {personalDebts != null ? (
          <MotionSection delay={0.12}>
            <div className="mt-10">
              <PersonalDebtsCard debts={personalDebts} todayIso={bakuTodayIso} />
            </div>
          </MotionSection>
        ) : null}

        {googleEmail != null || googleStatus === "linked" ? (
          <MotionSection delay={0.14}>
            <div className="mt-10">{googleCard}</div>
          </MotionSection>
        ) : null}

        {isAdmin ? (
          <MotionSection delay={0.16}>
            <div className="mt-12">
              <div className="flex items-center gap-3">
                <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink dark:text-white/90">
                  İdarəetmə
                </h2>
                <span className="h-px flex-1 bg-black/10 dark:bg-white/10" />
                {/* The studio is gated on the owner e-mail, not on the
                    admin RPC — show its door by the same test. On phones
                    this is the way in: the header's portal button is
                    desktop-only. */}
                {isOwnerEmail(user.email) ? (
                  <Link
                    href="/studio"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-black/10 bg-white/80 px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/55 transition hover:border-bank-blue/30 hover:text-bank-blue dark:border-white/15 dark:bg-white/10 dark:text-white/60 dark:hover:text-blue-400"
                  >
                    Reklam studiyası
                    <span aria-hidden>→</span>
                  </Link>
                ) : null}
              </div>
              <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                <FounderModeCard initialOn={founderMode} />
                <DebtNoticePanel debtors={debtors} />
                <BroadcastPanel recipients={recipientNames} />
                {rewardTotals.length > 0 ? (
                  <DailyRewardAdminCard totals={rewardTotals} />
                ) : null}
                {interestTotals.length > 0 ? (
                  <BankInterestAdminCard totals={interestTotals} />
                ) : null}
              </div>
              <div className="mt-4">
                <CreditOfferPanel
                  accountNames={recipientNames}
                  loanHolders={debtors.map((d) => d.name)}
                  offers={adminOffers}
                  netLiquidityAzn={adminNetLiquidity}
                  minRatePct={adminMinRatePct}
                />
              </div>
              {registrations.length > 0 && appUsers ? (
                <div className="mt-4">
                  <RegistrationsPanel
                    registrations={registrations}
                    profiles={appUsers}
                  />
                </div>
              ) : null}
              {appUsers ? (
                <div className="mt-4">
                  <AccessPanel
                    users={appUsers}
                    selfId={user.id}
                    externalCapPct={externalCapPct}
                  />
                </div>
              ) : null}
              {/* The rates panel (Faiz dərəcələri) moved to Tənzimləmələr.
                  The header gear opens it from sm up; on phones this line
                  is the way in — the bank header has no room for a gear. */}
              <p className="mt-4 px-1 text-[11px] text-black/45 dark:text-white/50">
                Faiz dərəcələri, komissiya və istiqraz ödənişləri:{" "}
                <Link
                  href="/settings"
                  className="font-semibold text-bank-blue transition hover:underline dark:text-blue-400"
                >
                  Tənzimləmələr <span aria-hidden>→</span>
                </Link>
              </p>
            </div>
          </MotionSection>
        ) : null}
      </section>
    </main>
  );
}
