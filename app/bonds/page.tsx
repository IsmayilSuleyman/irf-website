import { requireUserWithScope } from "@/lib/auth-guard";
import {
  getBondMarketData,
  type BondPaymentRow,
  type BondSeries,
} from "@/lib/bonds";
import { formatBakuDate } from "@/lib/user";
import { formatGrouped, formatUnits } from "@/lib/portfolio";
import { BankHeader } from "@/components/BankHeader";
import { FoldCard } from "@/components/FoldCard";
import { MotionSection } from "@/components/MotionSection";
import { BondActivity } from "@/components/bonds/BondActivity";
import { BondDesk } from "@/components/bonds/BondDesk";
import { BondAdminPanel } from "@/components/bonds/BondAdminPanel";
import { BondCardCarousel } from "@/components/bonds/BondCardCarousel";

export const dynamic = "force-dynamic";

const norm = (s: string) =>
  s.trim().toLocaleLowerCase("az-AZ").replace(/\s+/g, " ");

function formatDisplayDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.valueOf()) ? value : formatBakuDate(parsed);
}

const STATUS_META: Record<BondSeries["status"], { label: string; cls: string }> = {
  active: {
    label: "Aktiv",
    cls: "bg-brand-green-mist dark:bg-brand-green/15 text-status-paid dark:text-emerald-400",
  },
  matured: {
    label: "Ödənilib",
    cls: "bg-bank-blue-soft dark:bg-bank-blue/20 text-bank-blue dark:text-blue-400",
  },
  cancelled: {
    label: "Ləğv edilib",
    cls: "bg-black/5 dark:bg-white/10 text-black/55 dark:text-white/60",
  },
};

function MyPayments({ payments }: { payments: BondPaymentRow[] }) {
  return (
    <div className="glass p-4 sm:p-6">
      <h2 className="card-label">İstiqraz ödənişlərim</h2>
      {payments.length === 0 ? (
        <div className="py-5 text-center text-[13px] text-black/55 dark:text-white/60">
          Hələ kupon və ya nominal ödənişi yoxdur.
        </div>
      ) : (
        <div className="mt-2 flex flex-col divide-y divide-[color:var(--glass-border)]">
          {payments.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-3 py-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm text-ink dark:text-white/90">
                  {p.payment_kind === "principal" ? "Nominal dəyər" : "Kupon"} ·{" "}
                  {formatDisplayDate(p.due_date)}
                </span>
                <span className="text-[12px] text-black/55 dark:text-white/60">
                  <span className="num">{formatUnits(p.units)}</span> istiqraz üzrə
                </span>
              </div>
              <span className="num text-sm font-semibold text-status-paid dark:text-emerald-400">
                +{formatGrouped(p.amount_azn, 2)} ₼
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default async function BondsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  // External members buy bonds too; they only lose the family-portfolio links.
  const { scope } = await requireUserWithScope("/bonds");
  const isFamily = scope === "family";
  const sp = await searchParams;
  const data = await getBondMarketData();
  const dateLabel = formatBakuDate(new Date());

  if (!data) {
    return (
      <main
      className="min-h-screen bg-bank-section"
      data-access-scope={isFamily ? undefined : "external"}
    >
        <BankHeader dateLabel={dateLabel} isFamily={isFamily} />
        <div className="mx-auto max-w-5xl px-6 py-16 text-center text-sm text-black/55 dark:text-white/60">
          İstiqraz məlumatları yüklənmədi.
        </div>
      </main>
    );
  }

  const seriesNames = Object.fromEntries(data.series.map((s) => [s.id, s.name]));
  const requested = typeof sp?.s === "string" ? sp.s : null;
  const selected =
    data.series.find((s) => s.id === requested) ??
    data.series.find((s) => s.status === "active") ??
    data.series[0] ??
    null;

  // The wallet carousel: owned series first, then unowned ACTIVE series as
  // browsable cards (stamped "Sizdə yoxdur"). Settled series you never held
  // are noise and stay out.
  const ownedSeries = [
    ...data.series.filter((s) => s.my_units > 0),
    ...data.series.filter((s) => s.my_units <= 0 && s.status === "active"),
  ];

  // The admin tools lead only while they need İsmayıl; otherwise they fold
  // away at the bottom.
  const adminFirst =
    data.isAdmin && (data.series.length === 0 || data.adminPending.length > 0);

  // For İsmayıl `payments` holds every holder's rows; his personal card
  // should only show his own.
  const myPayments = data.isAdmin
    ? data.payments.filter(
        (p) => !!data.holderName && norm(p.holder_name) === norm(data.holderName),
      )
    : data.payments;

  return (
    <main
      className="min-h-screen bg-bank-section"
      data-access-scope={isFamily ? undefined : "external"}
    >
      <BankHeader
        dateLabel={dateLabel}
        isFamily={isFamily}
        settings={data.isAdmin}
      />

      <section className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
        <MotionSection>
          <h1 className="text-[28px] font-bold leading-tight tracking-[-0.025em] text-black/85 dark:text-white/90 sm:text-[32px]">
            İstiqraz bazarı
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-black/60 dark:text-white/65">
            Bankın kupon istiqrazları: dövri faiz ödənişi, müddətin sonunda
            nominalın qaytarılması.
          </p>
        </MotionSection>

        {adminFirst ? (
          <MotionSection delay={0.03}>
            <BondAdminPanel
              series={data.series}
              pending={data.adminPending}
              defaultOpen
            />
          </MotionSection>
        ) : null}

        {/* The viewer's wallet: one certificate card per series, owned first.
            It is the catalog too — each card's button drives the ?s=
            selection below. */}
        {ownedSeries.length > 0 ? (
          <MotionSection delay={0.04}>
            <BondCardCarousel
              series={ownedSeries}
              nowMs={Date.now()}
              selectedId={selected?.id ?? null}
            />
          </MotionSection>
        ) : null}

        {data.series.length === 0 ? (
          <MotionSection delay={0.08}>
            <div className="glass p-8 text-center text-sm text-black/60 dark:text-white/65">
              Hələ istiqraz buraxılışı yoxdur.
              {data.isAdmin
                ? " Yuxarıdakı formada ilk seriyanı buraxın."
                : " Yeni buraxılış elan olunanda bildiriş alacaqsınız."}
            </div>
          </MotionSection>
        ) : (
          <>
            {selected ? (
              // The certificates' trade buttons target this anchor: selecting
              // a series the page had already selected changes no pixels up
              // top, so the scroll IS the visible response.
              <MotionSection id="ticaret" delay={0.12} className="scroll-mt-24">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 className="text-lg font-bold tracking-[-0.02em] text-ink dark:text-white/90">
                    Ticarət · {selected.name}
                  </h2>
                  {selected.next_coupon_date ? (
                    <span className="text-[12px] text-black/60 dark:text-white/65">
                      Növbəti kupon:{" "}
                      {formatDisplayDate(selected.next_coupon_date)}
                    </span>
                  ) : null}
                </div>
                {selected.status === "active" ? (
                  <BondDesk
                    key={selected.id}
                    series={selected}
                    book={data.books[selected.id] ?? []}
                  />
                ) : (
                  <div className="glass p-8 text-center text-sm text-black/60 dark:text-white/65">
                    Bu seriya üzrə ticarət bağlıdır (
                    {STATUS_META[selected.status].label.toLocaleLowerCase("az-AZ")}).
                  </div>
                )}
              </MotionSection>
            ) : null}

            <MotionSection
              delay={0.16}
              className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start"
            >
              <BondActivity
                orders={data.myOrders}
                trades={data.myTrades}
                userId={data.user.id}
                holderName={data.holderName}
                seriesNames={seriesNames}
              />
              <MyPayments payments={myPayments} />
            </MotionSection>
          </>
        )}

        <MotionSection delay={0.2} className="flex flex-col gap-6">
          <FoldCard title="Necə işləyir">
            <p className="max-w-2xl text-[13px] leading-relaxed text-black/60 dark:text-white/65">
              Bank kupon istiqrazları buraxır: nominal dəyər üzərindən illik
              faiz müəyyən dövrlərlə ödənilir, müddətin sonunda isə nominal
              geri qaytarılır. İstiqrazları ilkin buraxılışdan alıb digər
              iştirakçılarla alqı-satqı edə bilərsiniz. Uyğunlaşmalar İsmayıl
              təsdiqləyənə qədər gözləmədə qalır.
            </p>
          </FoldCard>
          {data.isAdmin && !adminFirst ? (
            <BondAdminPanel series={data.series} pending={data.adminPending} />
          ) : null}
        </MotionSection>
      </section>
    </main>
  );
}
