import { requireUserWithScope } from "@/lib/auth-guard";
import { getMarketData } from "@/lib/market";
import { bestQuotes } from "@/lib/priceMath";
import { formatGroupedTrim } from "@/lib/portfolio";
import { formatBakuDate } from "@/lib/user";
import { Header } from "@/components/Header";
import { MotionSection } from "@/components/MotionSection";
import { PriceBadge } from "@/components/PriceBadge";
import { MarketCountdown } from "@/components/MarketCountdown";
import { FoldCard } from "@/components/FoldCard";
import { TradeDesk } from "@/components/market/TradeDesk";
import { MyActivity } from "@/components/market/MyActivity";
import { AdminSettlements } from "@/components/market/AdminSettlements";

export const dynamic = "force-dynamic";

export default async function MarketPage() {
  // External members trade here too (capped in place_order); they only lose
  // the links into the family portfolio.
  const { scope } = await requireUserWithScope("/market");
  const isFamily = scope === "family";
  const data = await getMarketData();
  const dateLabel = formatBakuDate(new Date());

  if (!data) {
    return (
      <main className="px-4 sm:px-6" data-access-scope={isFamily ? undefined : "external"}>
        <Header dateLabel={dateLabel} isFamily={isFamily} />
        <div className="mx-auto max-w-5xl py-16 text-center text-sm text-black/55 dark:text-white/60">
          Bazar məlumatları yüklənmədi.
        </div>
      </main>
    );
  }

  const notConfigured = data.status.unit_price <= 0;
  // The approval panel leads the page only while it needs İsmayıl (something
  // waits, or the market has to be set up); otherwise it folds away below.
  const adminFirst =
    data.isAdmin && (notConfigured || data.adminPending.length > 0);
  const externalCapLabel = formatGroupedTrim(
    data.status.external_cap_pct * 100,
    2,
  );
  // The commission is İsmayıl's setting (Tənzimləmələr) — quote with the one
  // the database prices orders by, not a constant.
  const quotes = bestQuotes(
    data.status.unit_price,
    data.status.best_buy_order,
    data.status.best_sell_order,
    data.status.fund_sell_capacity > 0,
    data.status.commission,
  );

  return (
    <main
      className="px-4 pb-10 sm:px-6 lg:pb-24"
      data-access-scope={isFamily ? undefined : "external"}
    >
      <Header dateLabel={dateLabel} isFamily={isFamily} settings={data.isAdmin} />

      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        {/* Intro + price band */}
        <MotionSection className="grid grid-cols-1 gap-5 lg:grid-cols-3 lg:items-end lg:gap-6">
          <div className="flex flex-col gap-3 lg:col-span-2">
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.025em] text-black/85 dark:text-white/90 sm:text-[32px]">
              Bazar
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-black/60 dark:text-white/65">
              Payları alıb-satın. Fond hər zaman{" "}
              <span className="font-semibold text-brand-red dark:text-red-400">Satış</span>{" "}
              qiyməti ilə geri alır; daha yüksək qiymətə satmaq üçün alıcı tapılmalıdır.
              Uyğunlaşmalar İsmayıl tərəfindən təsdiqlənənə qədər gözləmədə qalır.
            </p>
            {/* Pricing-basis disclosure + the session-aware market chip with
                its auto-refresh ring: the dashboard may show a livelier
                extended price, but ORDERS execute at the Sheet's official
                NAV — say so where the ticket is. */}
            <div className="flex flex-col items-start gap-2">
              <MarketCountdown compact />
              <p className="text-[12px] leading-relaxed text-black/55 dark:text-white/60">
                Sifarişlər cədvəldəki rəsmi pay qiyməti ilə icra olunur —
                seans (premarket/gecə) qiyməti ilə deyil.
              </p>
            </div>
          </div>
          <PriceBadge current={data.status.unit_price} ask={quotes.ask} bid={quotes.bid} />
        </MotionSection>

        {adminFirst && (
          <MotionSection delay={0.05}>
            <AdminSettlements pending={data.adminPending} defaultOpen />
          </MotionSection>
        )}

        {notConfigured ? (
          <MotionSection delay={0.1}>
            <div className="glass p-8 text-center text-sm text-black/60 dark:text-white/65">
              {data.isAdmin
                ? "Bazar hələ qurulmayıb. Başlamaq üçün yuxarıdakı “Cədvəldən sinxronla” düyməsinə basın."
                : "Bazar hələ aktiv deyil. Zəhmət olmasa İsmayıl ilə əlaqə saxlayın."}
            </div>
          </MotionSection>
        ) : (
          <>
            <MotionSection delay={0.1}>
              <TradeDesk
                status={data.status}
                book={data.book}
                availableToSell={data.availableToSell}
              />
            </MotionSection>

            <MotionSection delay={0.15}>
              <MyActivity
                orders={data.myOrders}
                trades={data.myTrades}
                userId={data.user.id}
                holderName={data.holderName}
              />
            </MotionSection>

            <MotionSection
              delay={0.2}
              className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start"
            >
              <FoldCard title="Necə işləyir">
                <ul className="flex flex-col gap-2.5 text-[13px] leading-relaxed text-black/60 dark:text-white/65">
                  <li>
                    Fond payı olduqca <B>Alış</B> qiymətinə satır, <B>Satış</B>{" "}
                    qiymətinə isə həmişə geri alır.
                  </li>
                  <li>
                    Aradakı qiymətlə verilən sifariş başqa iştirakçı ilə
                    uyğunlaşana qədər kitabçada gözləyir.
                  </li>
                  <li>
                    Qiymət <B>Satış</B> qiymətindən aşağı ola bilməz; satarkən{" "}
                    <B>Alış</B> qiymətinin 1,5 mislindən yuxarı da ola bilməz.
                  </li>
                  <li>
                    Kənar üzvlər birlikdə payların ən çox {externalCapLabel}%-ni
                    ala bilər.
                  </li>
                </ul>
              </FoldCard>
              {data.isAdmin && !adminFirst ? (
                <AdminSettlements pending={data.adminPending} />
              ) : null}
            </MotionSection>
          </>
        )}
      </div>
    </main>
  );
}

function B({ children }: { children: string }) {
  return (
    <strong className="font-semibold text-black/85 dark:text-white/90">
      {children}
    </strong>
  );
}
