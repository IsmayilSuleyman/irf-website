import { requireUserWithScope } from "@/lib/auth-guard";
import { getMarketData } from "@/lib/market";
import { bestQuotes } from "@/lib/priceMath";
import { formatBakuDate } from "@/lib/user";
import { Header } from "@/components/Header";
import { MotionSection } from "@/components/MotionSection";
import { PriceBadge } from "@/components/PriceBadge";
import { MarketCountdown } from "@/components/MarketCountdown";
import { OrderTicket } from "@/components/market/OrderTicket";
import { OrderBook } from "@/components/market/OrderBook";
import { MyOrders } from "@/components/market/MyOrders";
import { MyMatches } from "@/components/market/MyMatches";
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
      <main className="px-6" data-access-scope={isFamily ? undefined : "external"}>
        <Header dateLabel={dateLabel} isFamily={isFamily} />
        <div className="mx-auto max-w-5xl py-16 text-center text-sm text-black/55 dark:text-white/60">
          Bazar məlumatları yüklənmədi.
        </div>
      </main>
    );
  }

  const notConfigured = data.status.unit_price <= 0;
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
    <main className="px-6 pb-24" data-access-scope={isFamily ? undefined : "external"}>
      <Header dateLabel={dateLabel} isFamily={isFamily} settings={data.isAdmin} />

      <div className="mx-auto flex max-w-5xl flex-col gap-12">
        {/* Intro + price band */}
        <MotionSection className="grid grid-cols-1 gap-8 lg:grid-cols-3 lg:items-end">
          <div className="lg:col-span-2 flex flex-col gap-3">
            <h1 className="text-3xl font-black tracking-tight text-black dark:text-white/90">Bazar</h1>
            <p className="max-w-xl text-sm leading-relaxed text-black/55 dark:text-white/60">
              Payları alıb-satın. Fond hər zaman <span className="font-medium text-brand-red dark:text-red-400">Satış</span>{" "}
              qiyməti ilə geri alır; daha yüksək qiymətə satmaq üçün alıcı tapılmalıdır.
              Uyğunlaşmalar İsmayıl tərəfindən təsdiqlənənə qədər gözləmədə qalır.
            </p>
          </div>
          <div className="lg:col-span-1">
            <PriceBadge current={data.status.unit_price} ask={quotes.ask} bid={quotes.bid} />
            {/* Pricing-basis disclosure + the session-aware market chip with
                its auto-refresh ring: the dashboard may show a livelier
                extended price, but ORDERS execute at the Sheet's official
                NAV — say so where the ticket is. */}
            <div className="mt-2 flex flex-col items-start gap-1.5 lg:items-end">
              <MarketCountdown compact />
              <p className="text-[11px] leading-4 text-black/45 dark:text-white/50 lg:text-right">
                Sifarişlər cədvəldəki rəsmi pay qiyməti ilə icra olunur —
                seans (premarket/gecə) qiyməti ilə deyil.
              </p>
            </div>
          </div>
        </MotionSection>

        {data.isAdmin && (
          <MotionSection delay={0.05}>
            <AdminSettlements pending={data.adminPending} />
          </MotionSection>
        )}

        {notConfigured ? (
          <MotionSection delay={0.1}>
            <div className="glass p-8 text-center text-sm text-black/55 dark:text-white/60">
              {data.isAdmin
                ? "Bazar hələ qurulmayıb. Başlamaq üçün yuxarıdakı “Cədvəldən sinxronla” düyməsinə basın."
                : "Bazar hələ aktiv deyil. Zəhmət olmasa İsmayıl ilə əlaqə saxlayın."}
            </div>
          </MotionSection>
        ) : (
          <>
            <MotionSection delay={0.1} className="grid grid-cols-1 gap-8 lg:grid-cols-2">
              <OrderTicket status={data.status} availableToSell={data.availableToSell} />
              <OrderBook book={data.book} status={data.status} />
            </MotionSection>

            <MotionSection delay={0.15}>
              <MyOrders orders={data.myOrders} />
            </MotionSection>

            <MotionSection delay={0.2}>
              <MyMatches
                trades={data.myTrades}
                userId={data.user.id}
                holderName={data.holderName}
              />
            </MotionSection>
          </>
        )}
      </div>
    </main>
  );
}
