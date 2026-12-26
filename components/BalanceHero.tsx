// Personal /bank balance "hero": one big number for everything İsmayılBank
// owes the holder — deposit principal + bonds at nominal. Redesigned as ONE
// card in the CreditPanel language: the composition bar under the figure
// splits the total into its two legs (dot colors match the segments), each
// leg carries its facts as a short meta line plus an earnings chip, and the
// long small-print "Qeyd" paragraphs collapse into native <details>
// disclosures so they stop dominating the section. Server component — the
// only client piece is the Odometer the figure already used.
//
// With no bonds the same card renders the deposit-only story (no bar, no
// legs); with neither product it is just the 0,00 ₼ answer to "what do I
// have here" and the page's empty-state copy takes over below.
import { FoldChevron } from "@/components/FoldCard";
import { Odometer } from "@/components/Odometer";
import { formatGrouped, formatGroupedTrim, formatUnits } from "@/lib/portfolio";
import { formatBakuDate } from "@/lib/user";

function formatDisplayDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.valueOf()) ? value : formatBakuDate(parsed);
}

// Number-only money: integer when whole, 2 decimals otherwise. Caller appends
// the ₼ suffix (matches the rest of /bank).
function formatAmount(value: number): string {
  const hasFraction = Math.abs(value % 1) > 0.001;
  return formatGrouped(value, hasFraction ? 2 : 0);
}

function formatPercent(value: number | null): string {
  if (value == null) return "—";
  return `${formatGroupedTrim(value, 2)}%`;
}

function EarningsChip({ amountAzn }: { amountAzn: number }) {
  return (
    <span className="num inline-flex whitespace-nowrap rounded-full bg-brand-green-mist dark:bg-brand-green/15 px-2.5 py-0.5 text-[12px] font-semibold tabular-nums text-status-paid dark:text-emerald-400">
      ayda +{formatGrouped(amountAzn, 2)} ₼
    </span>
  );
}

function NoteDisclosure({ children }: { children: React.ReactNode }) {
  return (
    <details className="group mt-1.5">
      <summary className="inline-flex min-h-[32px] cursor-pointer list-none items-center gap-2 text-[12px] font-semibold text-black/60 transition hover:text-bank-blue dark:text-white/65 dark:hover:text-blue-400 [&::-webkit-details-marker]:hidden">
        Qeyd
        <FoldChevron className="group-open:rotate-180" />
      </summary>
      <p className="pb-1 text-[12px] leading-[1.55] text-black/55 dark:text-white/60">
        {children}
      </p>
    </details>
  );
}

function Leg({
  dotClass,
  label,
  amountAzn,
  meta,
  monthlyAzn,
  note,
}: {
  dotClass: string;
  label: string;
  amountAzn: number;
  meta?: React.ReactNode;
  monthlyAzn: number;
  note: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center gap-2">
        <span aria-hidden className={`h-2 w-2 rounded-full ${dotClass}`} />
        <p className="text-[12px] font-medium text-black/60 dark:text-white/65">
          {label}
        </p>
      </div>
      <p className="num mt-2 text-[1.6rem] font-semibold leading-none tracking-[-0.02em] tabular-nums text-ink dark:text-white/90">
        {formatAmount(amountAzn)}
        <span className="ml-0.5 text-[1.05rem] font-medium text-black/55 dark:text-white/60">₼</span>
      </p>
      {meta ? (
        <p className="mt-1.5 text-[12px] leading-5 text-black/55 dark:text-white/60">
          {meta}
        </p>
      ) : null}
      {monthlyAzn > 0 ? (
        <p className="mt-2.5">
          <EarningsChip amountAzn={monthlyAzn} />
        </p>
      ) : null}
      <NoteDisclosure>{note}</NoteDisclosure>
    </div>
  );
}

export function BalanceHero({
  depositedAzn,
  rewardAzn = 0,
  interestAzn = 0,
  interestTodayAzn = 0,
  interestFree = false,
  termMonths,
  annualRatePct,
  maturityBonusAzn,
  maturityDate,
  depositMonthlyAzn,
  bondValueAzn,
  bondUnits,
  bondIssues,
  bondMonthlyAzn,
}: {
  depositedAzn: number;
  /** Unsettled günlük mükafat claims — shown as part of the deposit until
   *  İsmayıl settles them into the Sheet (then they arrive as sheet deposit
   *  and leave this figure, so the total never double-counts). */
  rewardAzn?: number;
  /** Unsettled günlük faiz accruals — same settlement lifecycle as the
   *  rewards: part of the displayed deposit until settled into the Sheet. */
  interestAzn?: number;
  /** The interest credited this morning (yesterday's earning) — the "bu gün
   *  +X ₼" nudge in the meta line. */
  interestTodayAzn?: number;
  /** The bank owner's own deposit: no daily interest. */
  interestFree?: boolean;
  termMonths: number | null;
  annualRatePct: number | null;
  maturityBonusAzn: number | null;
  maturityDate: string | null;
  /** Interest the deposit accrues per month (paid at maturity, not monthly). */
  depositMonthlyAzn: number;
  /** Bonds at nominal — units × face value, active series only. */
  bondValueAzn: number;
  bondUnits: number;
  bondIssues: number;
  /** Average coupon income per month across the held series. */
  bondMonthlyAzn: number;
}) {
  // Sheet deposit + unsettled daily rewards + unsettled daily interest =
  // the deposit the holder sees.
  const depositTotalAzn =
    depositedAzn + Math.max(0, rewardAzn) + Math.max(0, interestAzn);
  const hasBonds = bondUnits > 0;
  const hasDeposit = depositTotalAzn > 0;
  const totalAzn = depositTotalAzn + bondValueAzn;
  const monthlyTotalAzn =
    Math.max(0, depositMonthlyAzn) + Math.max(0, bondMonthlyAzn);
  const depositPct = totalAzn > 0 ? (depositTotalAzn / totalAzn) * 100 : 0;
  const maturityEndAmount =
    maturityBonusAzn != null ? depositedAzn + maturityBonusAzn : null;
  const maturityDateLabel = formatDisplayDate(maturityDate);

  const hasTierMeta =
    (termMonths != null && termMonths > 0) ||
    (annualRatePct != null && annualRatePct > 0) ||
    (maturityEndAmount != null && maturityEndAmount !== depositedAzn) ||
    maturityDateLabel != null;

  // Two products, two notes: a term deposit (Sheet term cells filled) pays
  // its whole interest at maturity and accrues nothing daily; an on-demand
  // deposit earns the standing daily 10% effective annual — the owner's not.
  const depositNote = hasTierMeta ? (
    <>
      Bu müddətli depozitdir: faiz yalnız müddətin sonunda
      {maturityDateLabel ? ` (${maturityDateLabel})` : ""} ödənilir —
      vaxtından əvvəl çıxarılan depozitlərə faiz gəliri verilmir. Müddətli
      depozitə günlük faiz hesablanmır.
    </>
  ) : interestFree ? (
    <>Bu, bankın sahibinin öz depozitidir: ona faiz hesablanmır.</>
  ) : (
    <>
      Depozitə hər Bakı günü faiz hesablanır — illik effektiv 10%. Hər günün
      faizi növbəti gün balansa əlavə olunur və İsmayıl onu Sheet depozitinə
      köçürənədək «hesablaşılmamış» sayılır.
    </>
  );

  // Degenerate tiers read as noise, not facts — a 0-month term or a 0% rate
  // simply drops out of the meta line.
  const depositMeta = (
    <>
      {termMonths != null && termMonths > 0 ? <>müddət {termMonths} ay</> : null}
      {termMonths != null && termMonths > 0 && annualRatePct != null && annualRatePct > 0
        ? " · "
        : null}
      {annualRatePct != null && annualRatePct > 0 ? (
        <>illik {formatPercent(annualRatePct)}</>
      ) : null}
      {maturityEndAmount != null && maturityEndAmount !== depositedAzn ? (
        <>
          {(termMonths != null && termMonths > 0) ||
          (annualRatePct != null && annualRatePct > 0)
            ? " · "
            : null}
          müddət sonu{" "}
          <span className="num font-semibold text-brand-green-deep dark:text-emerald-400">
            {formatAmount(maturityEndAmount)} ₼
          </span>
        </>
      ) : null}
      {maturityDateLabel ? (
        <>
          {" "}
          ({maturityDateLabel}
          {maturityEndAmount == null || maturityEndAmount === depositedAzn
            ? "-dək"
            : ""}
          )
        </>
      ) : null}
      {rewardAzn > 0 ? (
        <>
          {hasTierMeta ? " · " : null}
          günlük mükafatlar{" "}
          <span className="num font-semibold text-status-paid dark:text-emerald-400">
            {formatAmount(rewardAzn)} ₼
          </span>{" "}
          daxil
        </>
      ) : null}
      {/* The daily-interest line: on an ON-DEMAND deposit (no term cells in
          the Sheet) it is the standing offer; a TERM deposit is governed by
          its own contract and only shows leftover unsettled interest from
          its on-demand days. Amounts join once they round to a visible
          qəpik. */}
      {interestFree && !hasTierMeta ? (
        <>{rewardAzn > 0 ? " · " : null}faizsiz</>
      ) : null}
      {!hasTierMeta && !interestFree ? (
        <>
          {rewardAzn > 0 ? " · " : null}
          günlük faiz (illik effektiv 10%)
          {interestAzn >= 0.005 ? (
            <>
              {" — "}
              <span className="num font-semibold text-status-paid dark:text-emerald-400">
                {formatAmount(interestAzn)} ₼
              </span>{" "}
              daxil
            </>
          ) : null}
          {interestTodayAzn >= 0.005 ? (
            <>
              , bu gün{" "}
              <span className="num font-semibold text-status-paid dark:text-emerald-400">
                +{formatGrouped(interestTodayAzn, 2)} ₼
              </span>
            </>
          ) : null}
        </>
      ) : interestAzn >= 0.005 ? (
        <>
          {" · "}hesablanmış günlük faiz{" "}
          <span className="num font-semibold text-status-paid dark:text-emerald-400">
            {formatAmount(interestAzn)} ₼
          </span>{" "}
          daxil
        </>
      ) : null}
    </>
  );

  return (
    <section className="glass p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {/* "Depozit balansım" only when the deposit IS the whole balance —
            calling an empty balance a deposit balance would imply a deposit
            that isn't there. */}
        <h1 className="card-label">
          {hasDeposit && !hasBonds ? "Depozit balansım" : "Ümumi balansım"}
        </h1>
        {monthlyTotalAzn > 0 ? <EarningsChip amountAzn={monthlyTotalAzn} /> : null}
      </div>

      <div
        className="num mt-3 font-bold leading-none tracking-[-0.025em] text-ink dark:text-white/90"
        style={{ fontSize: "clamp(2.6rem, 7vw, 3.6rem)" }}
      >
        <Odometer value={totalAzn} fractionDigits={2} suffix={"\u00a0₼"} />
      </div>

      {/* Composition bar: how the total splits between the two products.
          Segment colors match the leg dots below. */}
      {hasBonds && hasDeposit && totalAzn > 0 ? (
        <div className="mt-5 flex h-2 w-full gap-0.5 overflow-hidden rounded-full" aria-hidden>
          <span
            className="h-full rounded-l-full bg-bank-blue dark:bg-blue-500"
            style={{ width: `${depositPct}%` }}
          />
          <span className="h-full flex-1 rounded-r-full bg-sky-400 dark:bg-sky-400" />
        </div>
      ) : null}

      {hasBonds ? (
        <div className="mt-5 grid grid-cols-1 gap-6 border-t border-[color:var(--glass-border)] pt-5 sm:grid-cols-2 sm:gap-8">
          {hasDeposit ? (
            <Leg
              dotClass="bg-bank-blue dark:bg-blue-500"
              label="Depozit"
              amountAzn={depositTotalAzn}
              meta={depositMeta}
              monthlyAzn={depositMonthlyAzn}
              note={depositNote}
            />
          ) : null}
          <Leg
            dotClass="bg-sky-400"
            label="İstiqraz"
            amountAzn={bondValueAzn}
            meta={
              <>
                <span className="num">{formatUnits(bondUnits)}</span> istiqraz ·{" "}
                <span className="num">{bondIssues}</span> buraxılış · nominal dəyər
              </>
            }
            monthlyAzn={bondMonthlyAzn}
            note={
              <>
                İstiqrazlar nominal dəyəri ilə — müddətin sonunda geri qaytarılacaq
                məbləğlə — hesablanır. Kupon ödənişləri bu məbləğə daxil deyil, ayrıca
                ödənilir. Yalnız aktiv buraxılışlar sayılır: nominalı artıq ödənilmiş
                buraxılış balansdan çıxır.
              </>
            }
          />
        </div>
      ) : hasDeposit ? (
        <div className="mt-4">
          {/* The header chip already carries the monthly figure — deposit-only
              means it IS the deposit's, so no per-leg repeat here. */}
          <p className="text-[13px] leading-6 text-black/55 dark:text-white/60">
            {depositMeta}
          </p>
          <NoteDisclosure>{depositNote}</NoteDisclosure>
        </div>
      ) : null}
    </section>
  );
}
