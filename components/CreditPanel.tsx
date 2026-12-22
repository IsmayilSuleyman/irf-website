import { FoldChevron, FoldRow } from "@/components/FoldCard";
import { isPaymentPaid } from "@/lib/bankShared";
import type { BankPaymentScheduleItem } from "@/lib/bank";
import type { DailyLoanState } from "@/lib/loanInterest";
import { formatGrouped, formatGroupedTrim } from "@/lib/portfolio";

// The /bank credit section as ONE story instead of three floating tiles and
// a flat table: how much is left (hero), what happens next (highlighted next
// payment with a countdown), how far along the loan is (per-payment progress
// segments) and the full schedule as a timeline whose dots carry the status,
// so the row pills are no longer needed. Server component — no client JS.

const MS_DAY = 86_400_000;

function formatAmount(value: number): string {
  const hasFraction = Math.abs(value % 1) > 0.001;
  return formatGrouped(value, hasFraction ? 2 : 0);
}

// Hand-rolled "1 sentyabr 2026" — NOT Intl: the panel now also renders
// inside the client personal-debts card, and Intl's az-AZ locale is
// missing from Node's ICU (SSR printed "2026 M09 1" and hydration
// mismatched against the browser's proper output).
const AZ_MONTHS = [
  "yanvar", "fevral", "mart", "aprel", "may", "iyun",
  "iyul", "avqust", "sentyabr", "oktyabr", "noyabr", "dekabr",
];

function formatDateLabel(value: string): string {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (iso) {
    const month = AZ_MONTHS[Number(iso[2]) - 1];
    if (month) return `${Number(iso[3])} ${month} ${iso[1]}`;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.valueOf())) return value;
  // Shift to Baku (fixed UTC+4) before reading calendar parts.
  const baku = new Date(parsed.getTime() + 4 * 3_600_000);
  return `${baku.getUTCDate()} ${AZ_MONTHS[baku.getUTCMonth()]} ${baku.getUTCFullYear()}`;
}

// Whole days from "today" to the due date, both taken as Baku (fixed UTC+4)
// calendar days so the countdown flips at Baku midnight, not UTC's. null for
// unparseable dates.
function daysUntil(date: string, now: Date): number | null {
  const due = new Date(date).getTime();
  if (!Number.isFinite(due)) return null;
  const dayOf = (ms: number) => Math.floor((ms + 4 * 3_600_000) / MS_DAY);
  return dayOf(due) - dayOf(now.getTime());
}

type Row = {
  item: BankPaymentScheduleItem;
  paid: boolean;
  /** The first unpaid payment — the one the countdown points at. */
  isNext: boolean;
  late: boolean;
};

export function CreditPanel({
  outstandingAzn,
  monthlyPaymentAzn,
  schedule,
  title = "Kreditim",
  daily = null,
}: {
  outstandingAzn: number;
  monthlyPaymentAzn: number | null;
  schedule: BankPaymentScheduleItem[];
  /** Header eyebrow — personal installment debts reuse this panel with
   *  their own name. */
  title?: string;
  /** A daily-interest loan's engine result (lib/loanInterest): adds the
   *  principal/interest split, so the borrower sees early payments pay off. */
  daily?: DailyLoanState | null;
}) {
  const now = new Date();
  const firstUnpaidIdx = schedule.findIndex((p) => !isPaymentPaid(p.status));
  const rows: Row[] = schedule.map((item, i) => {
    const paid = isPaymentPaid(item.status);
    const isNext = i === firstUnpaidIdx;
    const d = daysUntil(item.date, now);
    return { item, paid, isNext, late: !paid && d != null && d < 0 };
  });

  const totalAzn = rows.reduce((s, r) => s + (r.item.amountAzn ?? 0), 0);
  const paidAzn = rows.reduce(
    (s, r) => s + (r.paid ? (r.item.amountAzn ?? 0) : 0),
    0,
  );
  const remainingCount = rows.filter((r) => !r.paid).length;
  const paidPct = totalAzn > 0 ? Math.round((paidAzn / totalAzn) * 100) : null;
  const settled = outstandingAzn <= 0 && remainingCount === 0;

  // A long plan shows the next three payments; the rest is one tap away.
  const foldSchedule = rows.length > 4;
  const preview = rows.filter((r) => !r.paid).slice(0, 3);

  const next = rows.find((r) => r.isNext) ?? null;
  const nextDays = next ? daysUntil(next.item.date, now) : null;
  const nextCountdown =
    nextDays == null
      ? null
      : nextDays < 0
        ? "Gecikir"
        : nextDays === 0
          ? "Bu gün"
          : nextDays === 1
            ? "Sabah"
            : `${nextDays} gün qaldı`;

  return (
    <section className="glass h-full overflow-hidden p-4 sm:p-6">
      <div>
        <div className="flex items-center justify-between gap-3">
          <h2 className="card-label min-w-0 break-words">{title}</h2>
          {settled ? (
            <span className="rounded-full bg-brand-green-mist dark:bg-brand-green/15 px-2.5 py-0.5 text-[12px] font-semibold text-status-paid dark:text-emerald-400">
              Tam ödənildi
            </span>
          ) : paidPct != null ? (
            <span className="whitespace-nowrap rounded-full bg-brand-green-mist dark:bg-brand-green/15 px-2.5 py-0.5 text-[12px] font-semibold tabular-nums text-status-paid dark:text-emerald-400">
              {paidPct}% ödənilib
            </span>
          ) : null}
        </div>

        {/* Hero row: the remaining debt carries the section; the next payment
            answers the only other question that matters — "what's due, when". */}
        <div className="mt-4 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
          <div>
            <p
              className={`num text-[2.25rem] font-bold leading-none tracking-[-0.025em] tabular-nums sm:text-[2.5rem] ${
                settled
                  ? "text-black/55 dark:text-white/60"
                  : "text-ink dark:text-white/90"
              }`}
            >
              {formatAmount(Math.max(0, outstandingAzn))}
              <span className="ml-1 text-[1.4rem] font-medium text-black/55 dark:text-white/60">
                ₼
              </span>
            </p>
            <p className="mt-1.5 text-xs text-black/55 dark:text-white/60">
              {settled ? "kredit bağlanıb" : daily ? "bu günə qalan borc" : "qalan borc"}
            </p>
            {daily && !settled ? (
              <p className="mt-1 text-[12px] tabular-nums text-black/55 dark:text-white/60">
                əsas borc {formatAmount(daily.principalRemainingAzn)} ₼ + faiz{" "}
                {formatAmount(daily.accruedInterestAzn)} ₼
              </p>
            ) : null}
          </div>

          {next ? (
            <div className="flex items-center gap-4 rounded-card border border-bank-blue-ring/60 dark:border-bank-blue/40 bg-bank-blue-soft/60 dark:bg-bank-blue/10 px-4 py-3">
              <div>
                <p className="card-label">
                  Növbəti ödəniş
                </p>
                <p className="mt-1 text-sm font-semibold text-ink dark:text-white/90">
                  {formatDateLabel(next.item.date)}
                </p>
              </div>
              <div className="text-right">
                <p className="num text-lg font-semibold tabular-nums text-bank-blue dark:text-blue-400">
                  {next.item.amountAzn != null
                    ? `${formatAmount(next.item.amountAzn)} ₼`
                    : monthlyPaymentAzn != null
                      ? `${formatAmount(monthlyPaymentAzn)} ₼`
                      : "—"}
                </p>
                {nextCountdown ? (
                  <p
                    className={`mt-0.5 text-[12px] font-semibold ${
                      next.late
                        ? "text-status-late dark:text-rose-400"
                        : "text-black/55 dark:text-white/60"
                    }`}
                  >
                    {nextCountdown}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>

        {/* One segment per payment: paid fills green, the next one is blue
            (red when overdue), the rest wait as neutral track. */}
        {rows.length > 0 ? (
          <>
            <div className="mt-6 flex gap-1" aria-hidden>
              {rows.map((r, i) => (
                <span
                  key={i}
                  className={`h-1.5 flex-1 rounded-full ${
                    r.paid
                      ? "bg-status-paid dark:bg-emerald-500"
                      : r.isNext
                        ? r.late
                          ? "bg-status-late"
                          : "bg-bank-blue dark:bg-blue-500"
                        : "bg-black/10 dark:bg-white/15"
                  }`}
                />
              ))}
            </div>
            <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-[12px] text-black/55 dark:text-white/60">
              <p className="tabular-nums">
                <span className="font-semibold text-status-paid dark:text-emerald-400">
                  {formatAmount(paidAzn)} ₼
                </span>{" "}
                ödənilib · ümumi {formatAmount(totalAzn)} ₼
              </p>
              {!settled ? (
                <p className="tabular-nums">
                  {remainingCount} ödəniş qalıb
                  {monthlyPaymentAzn != null
                    ? ` · ayda ${formatAmount(monthlyPaymentAzn)} ₼`
                    : ""}
                </p>
              ) : null}
            </div>
          </>
        ) : null}

        {/* Daily interest: the rate, what one day costs now, and what has
            been / will be paid — so an early payment visibly shrinks it. */}
        {daily ? (
          <div className="mt-5">
            <FoldRow
              title={`Faiz necə hesablanır — illik ${formatGroupedTrim(daily.terms.annualRatePct, 2)}%`}
            >
            <dl className="grid grid-cols-3 gap-3">
              <div className="min-w-0">
                <dt className="text-[12px] font-medium text-black/60 dark:text-white/65">
                  Faiz
                </dt>
                <dd className="num mt-1 text-sm font-semibold tabular-nums text-ink dark:text-white/90">
                  {formatGroupedTrim(daily.terms.annualRatePct, 2)}% illik
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[12px] font-medium text-black/60 dark:text-white/65">
                  Gündəlik
                </dt>
                <dd className="num mt-1 text-sm font-semibold tabular-nums text-ink dark:text-white/90">
                  {settled ? "—" : `${formatAmount(daily.dailyInterestAzn)} ₼`}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[12px] font-medium text-black/60 dark:text-white/65">
                  Ümumi faiz
                </dt>
                <dd className="num mt-1 text-sm font-semibold tabular-nums text-ink dark:text-white/90">
                  {formatAmount(daily.totalInterestAzn)} ₼
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-[12px] leading-relaxed text-black/55 dark:text-white/60">
              Faiz hər gün yalnız qalan əsas borca hesablanır: tez ödədikcə faiz
              azalır və növbəti ödənişlər yenidən hesablanır.
              {daily.interestPaidAzn > 0
                ? ` İndiyədək ${formatAmount(daily.interestPaidAzn)} ₼ faiz ödənilib.`
                : ""}
              {daily.overpaidAzn > 0
                ? ` Artıq ödəniş: ${formatAmount(daily.overpaidAzn)} ₼.`
                : ""}
            </p>
            </FoldRow>
          </div>
        ) : null}
      </div>

      {/* Schedule timeline: the dot IS the status (check = paid, blue ring =
          next, hollow = planned), so rows stay quiet — date left, amount
          right, and only the next row gets a tinted backdrop. */}
      {rows.length > 0 ? (
        <div
          className={`group/sched border-t border-[color:var(--glass-border)] pt-4 ${
            daily ? "" : "mt-5"
          }`}
        >
          <div className="flex items-baseline justify-between">
            <h3 className="text-[13px] font-semibold text-black/85 dark:text-white/90">
              Ödəniş cədvəli
            </h3>
            <span className="text-[12px] text-black/55 dark:text-white/60">
              {rows.length} ödəniş
            </span>
          </div>
          {foldSchedule ? (
            <>
              {preview.length > 0 ? (
                <div className="group-has-[details[open]]/sched:hidden">
                  <Schedule rows={preview} />
                </div>
              ) : null}
              <details className="group/all">
                <summary className="flex min-h-[40px] cursor-pointer list-none items-center gap-2 text-[13px] font-semibold text-bank-blue dark:text-blue-400 [&::-webkit-details-marker]:hidden">
                  <span className="group-open/all:hidden">
                    Bütün ödənişləri göstər
                  </span>
                  <span className="hidden group-open/all:inline">
                    Yalnız növbəti ödənişlər
                  </span>
                  <FoldChevron className="group-open/all:rotate-180" />
                </summary>
                <Schedule rows={rows} />
              </details>
            </>
          ) : (
            <Schedule rows={rows} />
          )}
        </div>
      ) : null}
    </section>
  );
}

function Schedule({ rows }: { rows: Row[] }) {
  return (
    <ol className="relative mt-2">
      {/* The rail sits behind the dots; top/bottom insets keep it from
          poking past the first and last dot centers. */}
      <span
        aria-hidden
        className="absolute bottom-5 left-[9px] top-5 w-px bg-black/10 dark:bg-white/15"
      />
      {rows.map((r, i) => (
              <li
                key={`${r.item.date}-${i}`}
                className={`relative flex items-center gap-4 py-2.5 ${
                  r.isNext
                    ? "-mx-2 rounded-xl bg-bank-blue-soft/60 dark:bg-bank-blue/10 px-2"
                    : ""
                }`}
              >
                <span
                  className={`relative z-10 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full ${
                    r.paid
                      ? "bg-status-paid text-white dark:bg-emerald-500"
                      : r.isNext
                        ? `border-2 bg-white dark:bg-[#101418] ${
                            r.late
                              ? "border-status-late"
                              : "border-bank-blue dark:border-blue-500"
                          }`
                        : "border-2 border-black/15 dark:border-white/20 bg-white dark:bg-[#101418]"
                  }`}
                >
                  {r.paid ? (
                    <svg
                      width="10"
                      height="10"
                      viewBox="0 0 12 12"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M2 6.2 4.8 9 10 3.4" />
                    </svg>
                  ) : r.isNext ? (
                    <span
                      className={`h-[7px] w-[7px] rounded-full ${
                        r.late ? "bg-status-late" : "bg-bank-blue dark:bg-blue-500"
                      }`}
                    />
                  ) : null}
                </span>
                <div className="min-w-0 flex-1">
                  <p
                    className={`truncate text-sm ${
                      r.paid
                        ? "font-medium text-black/55 dark:text-white/60"
                        : "font-semibold text-ink dark:text-white/90"
                    }`}
                  >
                    {formatDateLabel(r.item.date)}
                  </p>
                  {r.item.label ? (
                    <p className="mt-0.5 text-[12px] text-black/55 dark:text-white/60">
                      {r.item.label}
                    </p>
                  ) : null}
                  {r.item.principalAzn != null && r.item.interestAzn != null ? (
                    <p className="mt-0.5 text-[12px] tabular-nums text-black/55 dark:text-white/60">
                      əsas {formatAmount(r.item.principalAzn)} ₼ · faiz{" "}
                      {formatAmount(r.item.interestAzn)} ₼
                    </p>
                  ) : null}
                </div>
                <div className="text-right">
                  <p
                    className={`num text-sm font-semibold tabular-nums ${
                      r.paid
                        ? "text-black/55 dark:text-white/60"
                        : "text-ink dark:text-white/90"
                    }`}
                  >
                    {r.item.amountAzn != null
                      ? `${formatAmount(r.item.amountAzn)} ₼`
                      : "—"}
                  </p>
                  <p
                    className={`mt-0.5 text-[12px] font-semibold ${
                      r.paid
                        ? "text-status-paid dark:text-emerald-400"
                        : r.isNext
                          ? r.late
                            ? "text-status-late dark:text-rose-400"
                            : "text-bank-blue dark:text-blue-400"
                          : "text-black/35 dark:text-white/35"
                    }`}
                  >
                    {r.paid
                      ? "Ödənildi"
                      : r.isNext
                        ? r.late
                          ? "Gecikir"
                          : "Növbəti"
                        : "Planlaşdırılır"}
                  </p>
                </div>
              </li>
      ))}
    </ol>
  );
}
