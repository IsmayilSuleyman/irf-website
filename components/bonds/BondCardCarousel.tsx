import Link from "next/link";
import { formatGrouped, formatGroupedTrim, formatUnits } from "@/lib/portfolio";
import type { BondSeries } from "@/lib/bonds";

// "Mənim istiqrazlarım" as a wallet of certificate cards: side by side from
// sm up, swiped (native scroll-snap) on phones. Each card carries the series'
// whole story: the holding's nominal value, the coupon terms and what they
// pay per month, and an expiry track running from issue to maturity.

const MS_DAY = 86_400_000;

type Theme = {
  /** Card face gradient. */
  face: string;
  /** Large soft glow orb, top-right. */
  glow: string;
  /** Accent text on dark art (rates, earnings). */
  accent: string;
};

// Color IS the ownership code: vivid bank-blue means the viewer holds this
// series, a washed-out slate means they don't (the "Sizdə yoxdur" badge
// spells it out), and dark graphite means the series is settled. No more
// per-series edition hues — one glance sorts the wallet.
const OWNED_THEME: Theme = {
  face: "bg-[linear-gradient(135deg,#2b55c4_0%,#1d3d92_55%,#142a68_100%)]",
  glow: "bg-sky-400/30",
  accent: "text-sky-200",
};

const UNOWNED_THEME: Theme = {
  face: "bg-[linear-gradient(135deg,#64748b_0%,#4d5a70_55%,#3a465b_100%)]",
  glow: "bg-white/20",
  accent: "text-white/75",
};

// Matured/cancelled series keep their slot in the wallet but lose the live
// colors — a settled certificate reads as archived, not active.
const SETTLED_THEME: Theme = {
  face: "bg-[linear-gradient(135deg,#565d6b_0%,#414855_55%,#30353f_100%)]",
  glow: "bg-white/15",
  accent: "text-white/70",
};

function themeFor(series: BondSeries): Theme {
  if (series.status !== "active") return SETTLED_THEME;
  return series.my_units > 0 ? OWNED_THEME : UNOWNED_THEME;
}

// Hydration-safe Azerbaijani date labels — no Intl in a client component
// (the repo's hydration rule; same recipe as PerformanceChart). Series dates
// are YYYY-MM-DD, parsed as UTC midnight, so UTC parts are the calendar day.
const AZ_MONTHS_SHORT = [
  "yan", "fev", "mar", "apr", "may", "iyn",
  "iyl", "avq", "sen", "okt", "noy", "dek",
];

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (!Number.isFinite(d.valueOf())) return value;
  return `${d.getUTCDate()} ${AZ_MONTHS_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function CertificateCard({
  series,
  theme,
  nowMs,
  selected,
}: {
  series: BondSeries;
  theme: Theme;
  nowMs: number;
  /** The series the order form below is set to. */
  selected: boolean;
}) {
  const owned = series.my_units > 0;
  const holdingAzn = series.my_units * series.face_value_azn;
  const monthlyAzn =
    (holdingAzn * series.coupon_rate_pct) / 100 / 12;
  const couponPerPeriodAzn =
    (holdingAzn * series.coupon_rate_pct / 100) *
    (series.coupon_period_months / 12);
  // Unowned cards sell the terms instead of a holding: what ONE unit pays.
  const perUnitMonthlyAzn =
    (series.face_value_azn * series.coupon_rate_pct) / 100 / 12;
  const perUnitCouponAzn =
    ((series.face_value_azn * series.coupon_rate_pct) / 100) *
    (series.coupon_period_months / 12);

  const issueMs = new Date(series.issue_date).getTime();
  const maturityMs = new Date(series.maturity_date).getTime();
  const spanOk =
    Number.isFinite(issueMs) && Number.isFinite(maturityMs) && maturityMs > issueMs;
  const elapsedPct = spanOk
    ? Math.min(100, Math.max(0, ((nowMs - issueMs) / (maturityMs - issueMs)) * 100))
    : 0;
  const daysLeft = Number.isFinite(maturityMs)
    ? Math.max(0, Math.ceil((maturityMs - nowMs) / MS_DAY))
    : null;

  const active = series.status === "active";
  const statusLabel =
    series.status === "active"
      ? daysLeft != null && daysLeft > 0
        ? `${formatGrouped(daysLeft, 0)} gün qalıb`
        : "Bitir"
      : series.status === "matured"
        ? "Ödənilib"
        : "Ləğv edilib";

  return (
    <div
      className={`relative flex h-full w-full flex-col overflow-hidden rounded-[18px] ${theme.face} p-5 text-white shadow-[0_18px_40px_-20px_rgba(10,25,60,0.55)]`}
    >
      {/* Card art: a soft glow orb, a fine diagonal engraving, a giant
          watermark ₼ and an inner certificate frame — all decorative. */}
      <div aria-hidden className={`absolute -right-14 -top-16 h-48 w-48 rounded-full blur-2xl ${theme.glow}`} />
      <div
        aria-hidden
        className="absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "repeating-linear-gradient(45deg, #fff 0, #fff 1px, transparent 1px, transparent 7px)",
        }}
      />
      <div aria-hidden className="num pointer-events-none absolute -bottom-10 -right-2 select-none text-[10rem] font-black leading-none text-white/[0.06]">
        ₼
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-2 rounded-xl border border-white/15" />

      <div className="relative flex flex-1 flex-col">
        <div className="flex items-start justify-between gap-3">
          <p className="pt-0.5 text-[12px] font-medium text-white/80">
            <span className="max-sm:hidden">İsmayılBank · </span>
            İstiqraz sertifikatı
          </p>
          {/* An unowned series says so up here, so a browsable card can
              never be mistaken for a holding. */}
          <span className="flex shrink-0 flex-wrap justify-end gap-1.5">
            {!owned ? (
              <span className="rounded-full border border-white/40 px-2.5 py-px text-[12px] font-semibold text-white">
                Sizdə yoxdur
              </span>
            ) : null}
            <span
              className={`num shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold tabular-nums ${
                active ? "bg-white/15 text-white" : "bg-black/25 text-white/75"
              }`}
            >
              {statusLabel}
            </span>
          </span>
        </div>

        <div className="mt-2.5 flex items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold tracking-[-0.02em] sm:text-xl">
              {series.name}
            </p>
            <p className="mt-0.5 text-[12px] text-white/80">
              {owned ? (
                <>
                  <span className="num">{formatUnits(series.my_units)}</span> ədəd ×{" "}
                  <span className="num">{formatGrouped(series.face_value_azn, 2)}</span> ₼ nominal
                </>
              ) : series.primary_available > 0 ? (
                <>
                  1 ədədin nominalı ·{" "}
                  <span className="num">{formatUnits(series.primary_available)}</span> ədəd
                  buraxılışda
                </>
              ) : (
                <>1 ədədin nominalı · ilkin satış bitib — bazardan al</>
              )}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="num text-[1.7rem] font-bold leading-none tracking-[-0.025em] tabular-nums">
              {formatGrouped(owned ? holdingAzn : series.face_value_azn, 2)}
              <span className="ml-0.5 text-[1rem] font-medium text-white/60">₼</span>
            </p>
          </div>
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-4">
          <span className={`num rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-semibold tabular-nums ${theme.accent}`}>
            illik {formatGroupedTrim(series.coupon_rate_pct, 2)}%
          </span>
          <span className="num rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-semibold tabular-nums text-white/80">
            hər {series.coupon_period_months} ay kupon
          </span>
          {active && owned && monthlyAzn > 0 ? (
            <span className="num rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-semibold tabular-nums text-emerald-200">
              ayda +{formatGrouped(monthlyAzn, 2)} ₼
            </span>
          ) : null}
          {active && !owned && perUnitMonthlyAzn > 0 ? (
            <span className="num rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-semibold tabular-nums text-emerald-200">
              1 ədəd → ayda +{formatGrouped(perUnitMonthlyAzn, 2)} ₼
            </span>
          ) : null}
        </div>

        {/* Life track: issue → maturity. The fill is how much of the card's
            life has burned; the certificate "expires" where it ends. */}
        <div className="mt-3">
          <div className="flex h-1 w-full overflow-hidden rounded-full bg-white/20" aria-hidden>
            <span className="h-full rounded-full bg-white/90" style={{ width: `${elapsedPct}%` }} />
          </div>
          <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-3 text-[12px] text-white/80">
            <span>Buraxılış {formatDate(series.issue_date)}</span>
            <span>
              Bitmə{" "}
              <span className="font-semibold text-white/85">
                {formatDate(series.maturity_date)}
              </span>
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 text-[12px] text-white/80">
            <span>
              {active && series.next_coupon_date ? (
                <>
                  Növbəti kupon {formatDate(series.next_coupon_date)}
                  {owned && couponPerPeriodAzn > 0 ? (
                    <span className="num"> · +{formatGrouped(couponPerPeriodAzn, 2)} ₼</span>
                  ) : null}
                  {!owned && perUnitCouponAzn > 0 ? (
                    <span className="num">
                      {" "}· +{formatGrouped(perUnitCouponAzn, 2)} ₼ / ədəd
                    </span>
                  ) : null}
                </>
              ) : (
                "Kupon ödənişləri bitib"
              )}
            </span>
            <span className="num whitespace-nowrap">
              № {series.id.slice(0, 8)}
            </span>
          </div>
        </div>
        {active ? (
          <Link
            // The hash lands every click on the trading section, even when
            // this series was already the selected one.
            href={`/bonds?s=${series.id}#ticaret`}
            aria-current={selected ? "true" : undefined}
            className={`mt-4 flex min-h-[42px] items-center justify-center rounded-xl text-[13px] font-semibold transition ${
              selected
                ? "bg-white text-[#1d3d92] hover:bg-white/90"
                : "bg-white/15 text-white hover:bg-white/25"
            }`}
          >
            {selected ? "Aşağıda seçilib" : "Bu seriya ilə ticarət"}
          </Link>
        ) : null}
      </div>
    </div>
  );
}

export function BondCardCarousel({
  series,
  nowMs,
  selectedId,
}: {
  /** Owned series first, then unowned active ones as browsable cards —
   *  the page decides the ordering. */
  series: BondSeries[];
  /** Server render time — passed down so SSR and hydration agree on day math. */
  nowMs: number;
  selectedId: string | null;
}) {
  if (series.length === 0) return null;

  // Wallet totals count only what the viewer actually holds.
  const ownedCount = series.filter((x) => x.my_units > 0).length;
  const totalNominalAzn = series.reduce(
    (s, x) => s + x.my_units * x.face_value_azn,
    0,
  );
  const totalMonthlyAzn = series.reduce(
    (s, x) =>
      s +
      (x.status === "active"
        ? (x.my_units * x.face_value_azn * x.coupon_rate_pct) / 100 / 12
        : 0),
    0,
  );

  return (
    <section>
        <div className="min-w-0">
          <h2 className="card-label">
            {ownedCount > 0 ? "Mənim istiqrazlarım" : "İstiqraz seriyaları"}
          </h2>
          {ownedCount > 0 ? (
            <p className="mt-1 text-[13px] text-black/55 dark:text-white/60">
              <span className="num font-semibold text-ink dark:text-white/90">
                {formatGrouped(totalNominalAzn, 2)} ₼
              </span>{" "}
              nominal · {ownedCount} seriya sizdə
              {totalMonthlyAzn > 0 ? (
                <>
                  {" "}
                  ·{" "}
                  <span className="num font-semibold text-status-paid dark:text-emerald-400">
                    ayda +{formatGrouped(totalMonthlyAzn, 2)} ₼
                  </span>
                </>
              ) : null}
            </p>
          ) : (
            <p className="mt-1 text-[13px] text-black/55 dark:text-white/60">
              Hələ istiqrazınız yoxdur — kartlara baxın, bəyəndiyiniz seriya ilə
              ticarətə keçin.
            </p>
          )}
        </div>

      <div
        className="no-scrollbar -mx-4 mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-6 sm:overflow-visible sm:px-0"
        style={{ scrollPaddingInline: "1rem" }}
      >
        {series.map((s) => (
          <div
            key={s.id}
            className={`shrink-0 snap-start sm:w-auto ${
              series.length > 1 ? "w-[88%]" : "w-full"
            }`}
          >
            <CertificateCard
              series={s}
              theme={themeFor(s)}
              nowMs={nowMs}
              selected={s.id === selectedId}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
