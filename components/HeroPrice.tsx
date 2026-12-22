"use client";

import type { ReactNode } from "react";
import { formatAzn, formatGroupedTrim, formatUnits } from "@/lib/portfolio";
import { Odometer } from "@/components/Odometer";
import { Masked } from "@/components/Masked";
import { EXTENDED_META } from "@/components/extendedHoursMeta";
import { useLivePricing } from "@/components/LivePricing";
import type { ExtendedMode } from "@/lib/marketHours";

/**
 * A figure's subscription to the 3-5s live ticker: the BASE amounts
 * (without any session delta) plus the scale that maps the fund-wide
 * delta onto this figure (1 for the fund, the holder's share for a
 * personal slice, 1/totalUnits for the pay price). The server passes the
 * render-time numbers through the normal props too, so everything is
 * identical until the first poll lands.
 */
export type LiveFigure = {
  baseValue: number;
  baseDay: number | null;
  baseTotal: number | null;
  scale: number;
};

/** Fold the polled delta into a figure — same null semantics as the
 *  server's withExt/withExtPnl: a missing day change becomes the bare
 *  session move, a missing P&L stays missing. */
function applyLive(
  live: LiveFigure | undefined,
  ctx: ReturnType<typeof useLivePricing>,
  fallback: {
    value: number;
    day: number | null;
    total: number | null;
    mode: ExtendedMode | null | undefined;
  },
) {
  if (!live || !ctx) return fallback;
  const d = ctx.deltaAzn * live.scale;
  return {
    value: live.baseValue + d,
    day: live.baseDay != null ? live.baseDay + d : d !== 0 ? d : null,
    total: live.baseTotal != null ? live.baseTotal + d : null,
    mode: ctx.mode,
  };
}

// When an extended session's move is folded into the figures, the
// day-change label says so: everything since the last regular close, with
// the session's own glyph. During regular hours the plain wording stays.
function daySessionLabel(
  mode: ExtendedMode | null | undefined,
  regular: string,
): ReactNode {
  if (!mode) return regular;
  const meta = EXTENDED_META[mode];
  return (
    <>
      <span className={`mr-1 inline-flex align-[-2px] ${meta.iconTint}`}>
        {meta.icon}
      </span>
      son bağlanışdan
    </>
  );
}

type PersonalProps = {
  variant?: "personal";
  holderName: string;
  holdingValue: number;
  holdingPnl: number | null;
  dayChange: number | null;
  units: number;
  avgBuyPrice: number | null;
  toggle?: ReactNode;
  privacyToggle?: ReactNode;
  showGreeting?: boolean;
};

type FundProps = {
  variant: "fund";
  holderName: string;
  value: number;
  dayChange: number | null;
  totalChange: number | null;
  /** The extended session folded into the figures right now, if any. */
  sessionMode?: ExtendedMode | null;
  /** Subscribe the figures to the 3-5s live ticker. */
  live?: LiveFigure;
  toggle?: ReactNode;
  privacyToggle?: ReactNode;
  showGreeting?: boolean;
};

const changeTone = (n: number | null) =>
  n == null ? "text-black/45 dark:text-white/50" : n >= 0 ? "text-brand-green-deep dark:text-emerald-400" : "text-brand-red dark:text-red-400";

const changeText = (n: number | null) =>
  n == null ? null : `${n >= 0 ? "+" : ""}${formatAzn(n)}`;

// Neutral colour for masked amounts — the dots must not leak the sign.
const MASK_TONE = "text-black/35 dark:text-white/40";

export function Greeting({
  holderName,
  toggle,
  privacyToggle,
}: {
  holderName: string;
  toggle?: ReactNode;
  privacyToggle?: ReactNode;
}) {
  return (
    <div className="relative flex flex-col gap-0.5">
      {/* A soft green shade behind the right side of the greeting on phones
          (İsmayıl's ask) — the name's glow, spread into the corner. It
          bleeds past the screen edge; `main { overflow-x: clip }` in
          globals.css cuts it there so the page never gets wider. */}
      <span
        aria-hidden
        className="pointer-events-none absolute -right-8 -top-8 h-24 w-44 rounded-full bg-[radial-gradient(closest-side,rgba(22,163,74,0.22),rgba(22,163,74,0))] blur-md dark:bg-[radial-gradient(closest-side,rgba(52,211,153,0.22),rgba(52,211,153,0))] sm:hidden"
      />
      {/* Row 1: greeting + optional right-corner controls. On mobile the
          name drops to its own row below (so it never truncates); on
          desktop it stays inline. */}
      <div className="flex items-center justify-between gap-2">
        <div className="text-[13px] font-semibold uppercase tracking-[0.22em] text-brand-green-deep dark:text-emerald-400">
          Xoş gəldin,
          <span className="hero-name hidden sm:inline"> {holderName}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {privacyToggle}
          {toggle}
        </div>
      </div>
      <div className="hero-name text-[13px] font-semibold uppercase tracking-[0.22em] sm:hidden">
        {holderName}
      </div>
    </div>
  );
}

export function HeroPrice(props: PersonalProps | FundProps) {
  if (props.variant === "fund") {
    return <FundHero {...props} />;
  }

  const {
    holderName,
    holdingValue,
    holdingPnl,
    dayChange,
    units,
    avgBuyPrice,
    toggle,
    privacyToggle,
    showGreeting = true,
  } = props;

  const dayChangeStr = changeText(dayChange);
  const overallStr = changeText(holdingPnl);

  return (
    <div className="flex flex-col gap-4">
      {showGreeting && (
        <Greeting
          holderName={holderName}
          toggle={toggle}
          privacyToggle={privacyToggle}
        />
      )}
      <div className="flex items-end gap-4">
        {/* Kept in lockstep with FundHero below — İsmayıl wants the big
            money figure a notch smaller in BOTH dashboard views. */}
        <div
          className="num font-bold leading-none tracking-[-0.025em]"
          style={{ fontSize: "clamp(3rem, 9.35vw, 5.95rem)" }}
        >
          <Masked mask="••••">
            <Odometer value={holdingValue} fractionDigits={2} suffix="₼" />
          </Masked>
        </div>
      </div>
      <div className="flex flex-col gap-1 text-xs text-black/45 dark:text-white/50">
        <div>
          {dayChangeStr ? (
            <>
              günlük dəyişim{" "}
              <Masked mask="••••" className={MASK_TONE}>
                <span className={changeTone(dayChange)}>{dayChangeStr}</span>
              </Masked>
            </>
          ) : null}
          {dayChangeStr && overallStr ? " · " : null}
          {overallStr ? (
            <>
              ümumi dəyişim{" "}
              <Masked mask="••••" className={MASK_TONE}>
                <span className={changeTone(holdingPnl)}>{overallStr}</span>
              </Masked>
            </>
          ) : null}
        </div>
        <div>
          <Masked mask="••">{formatUnits(units)}</Masked> pay · ortalama alış qiyməti{" "}
          <span className="text-black/70 dark:text-white/75">
            <Masked mask="••••">
              {avgBuyPrice != null ? formatAzn(avgBuyPrice) : "N/A"}
            </Masked>
          </span>
        </div>
      </div>
    </div>
  );
}

function FundHero({
  holderName,
  value,
  dayChange,
  totalChange,
  sessionMode,
  live,
  toggle,
  privacyToggle,
  showGreeting = true,
}: FundProps) {
  const liveCtx = useLivePricing();
  const figures = applyLive(live, liveCtx, {
    value,
    day: dayChange,
    total: totalChange,
    mode: sessionMode,
  });
  value = figures.value;
  dayChange = figures.day;
  totalChange = figures.total;
  sessionMode = figures.mode;
  const dayStr = changeText(dayChange);
  const totalStr = changeText(totalChange);

  return (
    <div className="flex flex-col gap-4">
      {showGreeting && (
        <Greeting
          holderName={holderName}
          toggle={toggle}
          privacyToggle={privacyToggle}
        />
      )}
      <div className="flex items-end gap-4">
        {/* Sized for the fund view's two-thirds column, with the combined
            holders card taking the remaining third. */}
        <div
          className="num font-bold leading-none tracking-[-0.025em]"
          style={{ fontSize: "clamp(2.5rem, 8vw, 4.5rem)" }}
        >
          <Masked mask="••••">
            <Odometer value={value} fractionDigits={2} suffix="₼" />
          </Masked>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-black/45 dark:text-white/50">
        {dayStr ? (
          <span>
            {daySessionLabel(sessionMode, "günlük dəyişim")}{" "}
            <Masked mask="••••" className={MASK_TONE}>
              <span className={changeTone(dayChange)}>{dayStr}</span>
            </Masked>
          </span>
        ) : null}
        {totalStr ? (
          <span>
            ümumi dəyişim{" "}
            <Masked mask="••••" className={MASK_TONE}>
              <span className={changeTone(totalChange)}>{totalStr}</span>
            </Masked>
          </span>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The Yahoo-style summary that sits inside the performance chart card
 * (personal view): the headline figure, its day/total change with
 * percentages, and the units line. Percentages derive from the value
 * itself so they can never disagree with the ₼ figures beside them; they
 * stay visible in hide-amounts mode like every other return in the app.
 * Value mode shows the personal holding (masked in hide-amounts mode);
 * price mode passes masked=false — the unit price is the same public
 * number for every holder.
 */
export function ChartSummary({
  value,
  dayChange,
  totalChange,
  units,
  avgBuyPrice,
  masked = true,
  totalLabel = "ümumi fərq",
  sessionMode,
  live,
  action,
  session,
}: {
  value: number;
  dayChange: number | null;
  totalChange: number | null;
  units: number;
  avgBuyPrice: number | null;
  masked?: boolean;
  /** Second line's label — "ümumi fərq" by default, "son 3 ayda" in price mode. */
  totalLabel?: string;
  /** The extended session folded into the figures right now, if any —
   *  swaps "bu gün" for the honest session label + glyph. */
  sessionMode?: ExtendedMode | null;
  /** Subscribe the figures to the 3-5s live ticker. */
  live?: LiveFigure;
  /** Control cluster docked at the card's right edge beside the change rows
   *  (the extended-hours badge + the hide-amounts eye). sm+ only: on phones
   *  the chart card's header carries the eye, and the badge takes the
   *  `session` line below. */
  action?: ReactNode;
  /** Phones only: the extended-hours badge on its own line under the change
   *  rows, with its label and ₼ delta visible — it no longer shares the
   *  rows' width, so they stop wrapping. */
  session?: ReactNode;
}) {
  const liveCtx = useLivePricing();
  const figures = applyLive(live, liveCtx, {
    value,
    day: dayChange,
    total: totalChange,
    mode: sessionMode,
  });
  value = figures.value;
  dayChange = figures.day;
  totalChange = figures.total;
  sessionMode = figures.mode;
  const line = (amount: number | null, label: ReactNode) => {
    if (amount == null) return null;
    const base = value - amount;
    const pct = base > 0 ? amount / base : null;
    const amountNode = (
      <span className={changeTone(amount)}>{changeText(amount)}</span>
    );
    return (
      <div className="num text-[13px] font-semibold">
        {masked ? (
          <Masked mask="••••" className={MASK_TONE}>
            {amountNode}
          </Masked>
        ) : (
          amountNode
        )}
        {pct != null ? (
          <span className={changeTone(amount)}>
            {" "}
            ({pct >= 0 ? "+" : "-"}
            {formatGroupedTrim(Math.abs(pct) * 100, 2)}%)
          </span>
        ) : null}{" "}
        <span className="font-normal text-black/55 dark:text-white/60">
          {label}
        </span>
      </div>
    );
  };

  const headline = (
    <Odometer
      value={value}
      fractionDigits={2}
      suffix="₼"
      suffixClassName="ml-[0.15em] text-[0.62em] font-medium text-black/50 dark:text-white/55"
    />
  );

  return (
    <div className="mb-5 flex flex-col gap-2">
      <div
        className="num font-bold leading-none tracking-[-0.025em]"
        style={{ fontSize: "clamp(2.34rem, 6.8vw, 3.4rem)" }}
      >
        {masked ? <Masked mask="••••">{headline}</Masked> : headline}
      </div>
      {/* sm+: the badge + eye cluster rides beside the change rows,
          top-aligned with the "bu gün" line — İsmayıl's pick over shrinking
          the figure to make room next to it. Phones: the rows get the whole
          width (one line each) and the badge follows on its own line. */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          {line(dayChange, daySessionLabel(sessionMode, "bu gün"))}
          {line(totalChange, totalLabel)}
        </div>
        {action ? <div className="hidden shrink-0 sm:block">{action}</div> : null}
      </div>
      {session ? <div className="sm:hidden">{session}</div> : null}
      <div className="text-xs text-black/55 dark:text-white/60">
        <Masked mask="••">{formatUnits(units)}</Masked> pay · ortalama alış
        qiyməti{" "}
        <span className="text-black/70 dark:text-white/75">
          <Masked mask="••••">
            {avgBuyPrice != null ? formatAzn(avgBuyPrice) : "N/A"}
          </Masked>
        </span>
      </div>
    </div>
  );
}
