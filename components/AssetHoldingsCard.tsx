"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { AnimatePresence, m } from "framer-motion";
import { Masked } from "@/components/Masked";
import {
  formatAzn,
  formatGrouped,
  formatUnits,
  formatUsd,
} from "@/lib/portfolio";
import { ASSET_ICONS } from "@/components/assetIcons";
import { HoldingDetailChart } from "@/components/HoldingDetailChart";
import { RowSpark } from "@/components/RowSpark";
import { SparkRangeToggle } from "@/components/SparkRangeToggle";
import { EXTENDED_META } from "@/components/extendedHoursMeta";
import type { ExtendedMode } from "@/lib/marketHours";
import type { AssetPosition } from "@/lib/personalAssets";
import {
  availableSparkRanges,
  initialSparkRange,
  type RowSparkSet,
  type SparkRange,
} from "@/lib/sparkRanges";

// "Aktivlərim" — the holder's whole personal book: İRF pays and the ETF
// positions from the Aktivlər ledger, ranked by value. The row anatomy
// deliberately mirrors Fond Portfeli's AllocationList (rank badge with the
// day's movement arrow, round icon chip, big ticker over the muted
// meta-line, fixed-width number grid, %↔₼ flip pills) — with Masked on the
// amounts, because unlike the fund list this card is personal.

export type IrfHoldingSummary = {
  units: number;
  avgBuyAzn: number | null;
  /** The unit price, for the Hazırki Qiymət column. */
  priceAzn: number;
  valueAzn: number;
  dayChangePct: number | null;
  /** The viewer's own ₼ day delta (their slice, not the fund's). */
  dayChangeAzn: number | null;
  totalPnlAzn: number | null;
  /** Unit-price sparkline windows (minute snapshots for Günlük, the
   *  recorded daily prices for Yarımillik / İllik). */
  sparks?: RowSparkSet;
  /** The extended session folded into the figures right now, if any. */
  sessionMode?: ExtendedMode | null;
};


type ColumnKey = "value" | "price" | "totalChange" | "dayChange";

const COLUMNS: { key: ColumnKey; label: string }[] = [
  { key: "value", label: "Ümumi dəyəri" },
  { key: "price", label: "Hazırki qiymət" },
  { key: "totalChange", label: "Ümumi dəyişim" },
  { key: "dayChange", label: "Günlük dəyişim" },
];

// The mini charts behind the rows are off until the viewer asks for them
// (İsmayıl, 2026-12: no graph on every surface); the choice is remembered on
// the device. An opened row always has its own, larger chart.
const MINI_CHART_KEY = "irf-mini-qrafik";

type Row = {
  key: string;
  icon: ReactNode;
  symbol: string;
  name: string;
  /** Paid basis, AZN — fractional unit counts stay off the collapsed row. */
  mayaAzn: number | null;
  /** Exact unit count — drill-down only. */
  units: number;
  /** Price series per window for the row-backdrop sparkline. */
  sparks?: RowSparkSet;
  avgText: string | null;
  /** Average purchase price in the sparklines' own unit (₼ for İRF, $ else). */
  avgPrice: number | null;
  /** Formats a price in that unit, for the opened row's chart. */
  formatPrice: (v: number) => string;
  priceText: string | null;
  valueAzn: number;
  dayChangePct: number | null;
  dayChangeAzn: number | null;
  totalPnlAzn: number | null;
  totalPnlPct: number | null;
  /** The extended session behind the row's day figure, if any. */
  sessionMode?: ExtendedMode | null;
};

function AnimatedFigure({
  keyName,
  inline = false,
  children,
}: {
  keyName: string;
  inline?: boolean;
  children: ReactNode;
}) {
  return (
    <m.span
      key={keyName}
      initial={{ opacity: 0, y: -4, scale: 0.92 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -4, scale: 0.92 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      style={{ display: inline ? "inline-block" : "inline-flex" }}
    >
      {children}
    </m.span>
  );
}

function ChangeBadge({
  pct,
  amountAzn,
  mode,
  onToggle,
  variant = "filled",
}: {
  pct: number;
  amountAzn?: number | null;
  mode: "pct" | "amount";
  onToggle?: () => void;
  variant?: "filled" | "outlined";
}) {
  const hasAmount = amountAzn != null && Number.isFinite(amountAzn);
  const showAmount = mode === "amount" && hasAmount;
  const ref = showAmount ? (amountAzn as number) : pct;
  const up = ref >= 0;
  const cls =
    variant === "filled"
      ? up
        ? "border border-transparent bg-brand-green/15 text-brand-green-deep dark:text-emerald-400"
        : "border border-transparent bg-brand-red/15 text-brand-red dark:text-red-400"
      : up
        ? "border border-brand-green/40 text-brand-green-deep dark:text-emerald-400"
        : "border border-brand-red/40 text-brand-red dark:text-red-400";
  // Amounts are personal — mask them; percentages stay visible app-wide.
  const label = showAmount ? (
    <Masked mask="••••">
      {`${(amountAzn as number) > 0 ? "+" : (amountAzn as number) < 0 ? "-" : ""}${formatAzn(Math.abs(amountAzn as number))}`}
    </Masked>
  ) : (
    `${up ? "+" : "−"}${formatGrouped(Math.abs(pct) * 100, 1)}%`
  );
  const base = `num inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${cls}`;
  if (!onToggle || !hasAmount) {
    return <span className={base}>{label}</span>;
  }
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={showAmount}
      className={`${base} cursor-pointer transition hover:brightness-95`}
    >
      <AnimatePresence mode="wait" initial={false}>
        <m.span
          key={showAmount ? "amount" : "pct"}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
          className="inline-block whitespace-nowrap"
        >
          {label}
        </m.span>
      </AnimatePresence>
    </button>
  );
}

// Same lightweight ranking recipe as AllocationList: yesterday's value is
// derived from today's day change, so the arrow shows intraday rank moves.
function yesterdayValueOf(r: Row): number {
  const dp = r.dayChangePct;
  if (dp == null || !Number.isFinite(dp) || 1 + dp === 0) return r.valueAzn;
  return r.valueAzn / (1 + dp);
}

function RankBadge({ rank, delta }: { rank: number; delta: number }) {
  return (
    <div className="num flex w-6 shrink-0 items-center text-xs text-black/55 dark:text-white/60 sm:w-7">
      <span className="w-3 text-right tabular-nums">{rank}</span>
      <span className="flex flex-1 items-center justify-center">
        {delta > 0 ? (
          <svg
            aria-label={`${delta} yer qalxıb`}
            viewBox="0 0 10 10"
            className="h-2.5 w-2.5 fill-brand-green"
          >
            <path d="M5 1.5 L9 8 L1 8 Z" />
          </svg>
        ) : delta < 0 ? (
          <svg
            aria-label={`${-delta} yer düşüb`}
            viewBox="0 0 10 10"
            className="h-2.5 w-2.5 fill-brand-red"
          >
            <path d="M5 8.5 L1 2 L9 2 Z" />
          </svg>
        ) : (
          <span aria-label="dəyişiklik yoxdur" className="h-2.5 w-2.5" />
        )}
      </span>
    </div>
  );
}

function OptionLabel({ children }: { children: ReactNode }) {
  return (
    <span className="text-[12px] text-black/55 dark:text-white/60">{children}</span>
  );
}

function OptionChip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-[32px] rounded-full border px-3 text-[12px] font-medium transition ${
        on
          ? "border-transparent bg-brand-green/15 text-brand-green-deep dark:text-emerald-400"
          : "border-black/10 text-black/60 hover:text-black/85 dark:border-white/15 dark:text-white/65 dark:hover:text-white/90"
      }`}
    >
      {children}
    </button>
  );
}

/** One label-over-figure pair in an opened row. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[12px] leading-snug text-black/55 dark:text-white/60">
        {label}
      </dt>
      <dd className="num mt-0.5 text-[13px] font-semibold text-black/85 dark:text-white/90">
        {children}
      </dd>
    </div>
  );
}

/** ₼ (masked in hide-amounts mode) and % together; the sign sets the tone. */
function Change({ amount, pct }: { amount: number; pct: number | null }) {
  const up = amount >= 0;
  const pctText =
    pct != null
      ? `${pct >= 0 ? "+" : "−"}${formatGrouped(Math.abs(pct) * 100, 1)}%`
      : null;
  return (
    <span
      className={
        up
          ? "text-brand-green-deep dark:text-emerald-400"
          : "text-brand-red dark:text-red-400"
      }
    >
      <Masked mask="••••">{`${up ? "+" : "−"}${formatAzn(Math.abs(amount))}`}</Masked>
      {pctText ? ` (${pctText})` : ""}
    </span>
  );
}

export function AssetHoldingsCard({
  positions,
  irf,
  sparks,
  showBuyHint = true,
}: {
  positions: AssetPosition[];
  /** The viewer's İRF pay position. */
  irf?: IrfHoldingSummary | null;
  /** Sparkline windows per ETF symbol, for the row sparklines. */
  sparks?: Record<string, RowSparkSet>;
  /** false for İsmayıl — the how-to-order note is not for the counterparty. */
  showBuyHint?: boolean;
}) {
  const [visible, setVisible] = useState<Record<ColumnKey, boolean>>({
    value: true,
    price: true,
    totalChange: true,
    dayChange: true,
  });
  const [dayMode, setDayMode] = useState<Record<string, "pct" | "amount">>({});
  const [totalMode, setTotalMode] = useState<Record<string, "pct" | "amount">>(
    {},
  );
  // Which rows have their detail drill-down open (AllocationList recipe).
  const [openRows, setOpenRows] = useState<Record<string, boolean>>({});
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsId = useId();
  const [miniCharts, setMiniCharts] = useState(false);
  useEffect(() => {
    try {
      if (window.localStorage.getItem(MINI_CHART_KEY) === "1")
        setMiniCharts(true);
    } catch {
      // Blocked storage: the default stands.
    }
  }, []);
  const toggleMiniCharts = () => {
    const next = !miniCharts;
    setMiniCharts(next);
    try {
      window.localStorage.setItem(MINI_CHART_KEY, next ? "1" : "0");
    } catch {
      // Not persisted: off again on the next visit.
    }
  };
  // Which window the charts draw: the rows' mini ones and an opened row's.
  const [sparkRange, setSparkRange] = useState<SparkRange>(() =>
    initialSparkRange([
      irf?.sparks,
      ...positions.map((p) => sparks?.[p.symbol]),
    ]),
  );
  // Fresh sparklines fade in only once the viewer has switched windows.
  const [sparkSwitched, setSparkSwitched] = useState(false);
  const pickSparkRange = (r: SparkRange) => {
    setSparkRange(r);
    setSparkSwitched(true);
  };

  const rows: Row[] = [
    ...(irf
      ? [
          {
            key: "İRF",
            icon: ASSET_ICONS.irf,
            symbol: "İRF",
            name: "İRF Payı",
            mayaAzn:
              irf.totalPnlAzn != null
                ? irf.valueAzn - irf.totalPnlAzn
                : irf.avgBuyAzn != null
                  ? irf.avgBuyAzn * irf.units
                  : null,
            units: irf.units,
            sparks: irf.sparks,
            avgText:
              irf.avgBuyAzn != null
                ? `${formatGrouped(irf.avgBuyAzn, 2)}₼`
                : null,
            avgPrice: irf.avgBuyAzn,
            formatPrice: (v: number) => `${formatGrouped(v, 2)}₼`,
            priceText: formatAzn(irf.priceAzn),
            valueAzn: irf.valueAzn,
            dayChangePct: irf.dayChangePct,
            dayChangeAzn: irf.dayChangeAzn,
            totalPnlAzn: irf.totalPnlAzn,
            totalPnlPct:
              irf.totalPnlAzn != null && irf.valueAzn - irf.totalPnlAzn > 0
                ? irf.totalPnlAzn / (irf.valueAzn - irf.totalPnlAzn)
                : null,
            sessionMode: irf.sessionMode ?? null,
          },
        ]
      : []),
    ...positions.map((p) => ({
      key: p.symbol,
      icon: p.iconKey ? ASSET_ICONS[p.iconKey] : null,
      symbol: p.symbol,
      name: p.label,
      mayaAzn: p.costBasisAzn,
      units: p.units,
      sparks: sparks?.[p.symbol],
      avgText: p.avgBuyUsd != null ? `${formatGrouped(p.avgBuyUsd, 2)}$` : null,
      avgPrice: p.avgBuyUsd ?? null,
      formatPrice: (v: number) => `${formatGrouped(v, 2)}$`,
      priceText: p.priceUsd != null ? formatUsd(p.priceUsd) : null,
      valueAzn: p.valueAzn ?? 0,
      dayChangePct: p.dayChangePct,
      dayChangeAzn: p.dayChangeAzn,
      totalPnlAzn: p.totalPnlAzn,
      totalPnlPct: p.totalPnlPct,
      sessionMode: p.sessionMode ?? null,
    })),
  ].sort((a, b) => b.valueAzn - a.valueAzn);
  if (rows.length === 0) return null;

  const totalValue = rows.reduce((s, r) => s + r.valueAzn, 0);
  const hasPnl = rows.some((r) => r.totalPnlAzn != null);
  const totalPnl = hasPnl
    ? rows.reduce((s, r) => s + (r.totalPnlAzn ?? 0), 0)
    : null;

  const yesterdayRanked = [...rows].sort(
    (a, b) => yesterdayValueOf(b) - yesterdayValueOf(a),
  );
  const yesterdayRank = new Map(yesterdayRanked.map((r, i) => [r.key, i + 1]));

  // The window picker shows once any row has any window to draw.
  const hasSparks = availableSparkRanges(rows.map((r) => r.sparks)).length > 0;

  const toggle = (key: ColumnKey) =>
    setVisible((v) => ({ ...v, [key]: !v[key] }));
  const flipMode = (setter: typeof setDayMode, key: string) =>
    setter((m) => ({ ...m, [key]: m[key] === "amount" ? "pct" : "amount" }));

  // Every change pill at once; a single pill still flips on its own.
  const allAmounts = rows.every(
    (r) => dayMode[r.key] === "amount" && totalMode[r.key] === "amount",
  );
  const flipAll = () => {
    const next = Object.fromEntries(
      rows.map((r) => [r.key, allAmounts ? "pct" : "amount"] as const),
    );
    setDayMode(next);
    setTotalMode(next);
  };

  return (
    <div className="glass flex flex-col gap-3 p-4 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="card-label">
          Aktivlərim
        </span>
        <span className="num text-sm font-semibold text-black/85 dark:text-white/90">
          <Masked mask="••••">{formatAzn(totalValue)}</Masked>
          {totalPnl != null ? (
            <span
              className={`ml-2 text-[12px] font-semibold ${
                totalPnl >= 0
                  ? "text-brand-green-deep dark:text-emerald-400"
                  : "text-brand-red dark:text-red-400"
              }`}
            >
              <Masked mask="••••">
                {`${totalPnl >= 0 ? "+" : ""}${formatAzn(totalPnl)}`}
              </Masked>
            </span>
          ) : null}
        </span>
      </div>

      {/* One button for every view choice, so the list itself starts right
          under the card's title. */}
      <div>
        <button
          type="button"
          aria-expanded={optionsOpen}
          aria-controls={optionsId}
          onClick={() => setOptionsOpen((o) => !o)}
          className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition ${
            optionsOpen
              ? "border-transparent bg-brand-green/15 text-brand-green-deep dark:text-emerald-400"
              : "border-black/10 text-black/60 hover:text-black/85 dark:border-white/15 dark:text-white/65 dark:hover:text-white/90"
          }`}
        >
          Görünüş
          <svg
            aria-hidden
            viewBox="0 0 10 6"
            className={`h-1.5 w-2.5 fill-none stroke-current transition-transform ${
              optionsOpen ? "rotate-180" : ""
            }`}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m1 1 4 4 4-4" />
          </svg>
        </button>
        {optionsOpen ? (
          <div
            id={optionsId}
            className="mt-2.5 grid grid-cols-1 items-center gap-x-3 gap-y-1.5 rounded-[14px] bg-black/5 p-3.5 dark:bg-white/[0.07] sm:grid-cols-[88px_minmax(0,1fr)] sm:gap-y-2.5"
          >
            <OptionLabel>Sütunlar</OptionLabel>
            <div className="flex flex-wrap gap-1.5">
              {COLUMNS.map((col) => (
                <OptionChip
                  key={col.key}
                  on={visible[col.key]}
                  onClick={() => toggle(col.key)}
                >
                  {col.label}
                </OptionChip>
              ))}
              {hasSparks ? (
                <OptionChip on={miniCharts} onClick={toggleMiniCharts}>
                  Mini qrafik
                </OptionChip>
              ) : null}
            </div>
            <OptionLabel>Dəyişim</OptionLabel>
            <div className="flex flex-wrap gap-1.5">
              <OptionChip on={!allAmounts} onClick={() => allAmounts && flipAll()}>
                Faizlə (%)
              </OptionChip>
              <OptionChip on={allAmounts} onClick={() => !allAmounts && flipAll()}>
                Məbləğlə (₼)
              </OptionChip>
            </div>
            {hasSparks && miniCharts ? (
              <>
                <OptionLabel>Qrafik dövrü</OptionLabel>
                <div>
                  <SparkRangeToggle value={sparkRange} onChange={pickSparkRange} />
                </div>
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      <ul className="flex flex-col divide-y divide-[color:var(--glass-border)]">
        {rows.map((row, i) => {
          const rank = i + 1;
          const delta = (yesterdayRank.get(row.key) ?? rank) - rank;
          const showPrice = visible.price && row.priceText != null;
          // A gifted position has no basis to percent against (pct null) but
          // still shows its ₼ gain as an amount-only pill.
          const showTotal =
            visible.totalChange &&
            (row.totalPnlPct != null || row.totalPnlAzn != null);
          const showDay = visible.dayChange && row.dayChangePct != null;
          const isOpen = !!openRows[row.key];
          const toggleOpen = () =>
            setOpenRows((m) => ({ ...m, [row.key]: !m[row.key] }));
          const sparkSeries = row.sparks?.[sparkRange];
          return (
            <li key={row.key} className="flex flex-col py-3">
              <div className="relative flex items-start gap-2 sm:gap-3">
                {/* The picked window's movement as the row's backdrop — the
                    tile treatment, so it costs no horizontal space. Günlük
                    tints like the day badge (vs the previous close); keyed
                    by window so a switch remounts it (and fades it in). */}
                {miniCharts && sparkSeries && sparkSeries.length > 1 ? (
                  <RowSpark
                    key={sparkRange}
                    values={sparkSeries}
                    id={`rowspark-${row.key}-${sparkRange}`}
                    fadeIn={sparkSwitched}
                    up={
                      sparkRange === "day" && row.dayChangePct != null
                        ? row.dayChangePct >= 0
                        : null
                    }
                  />
                ) : null}
                <div
                  className="flex min-w-0 flex-1 cursor-pointer select-none items-center gap-2 sm:gap-2.5"
                  role="button"
                  tabIndex={0}
                  aria-expanded={isOpen}
                  onClick={toggleOpen}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggleOpen();
                    }
                  }}
                >
                  <RankBadge rank={rank} delta={delta} />
                  <span
                    aria-hidden
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-black/5 dark:bg-white/10"
                  >
                    {row.icon}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="num min-w-0 truncate text-[15px] font-semibold leading-tight text-black/85 dark:text-white/90">
                        {row.symbol}
                      </span>
                      <svg
                        aria-hidden
                        viewBox="0 0 10 6"
                        className={`h-1.5 w-2.5 shrink-0 fill-none stroke-current text-black/30 transition-transform dark:text-white/35 ${
                          isOpen ? "rotate-180" : ""
                        }`}
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="m1 1 4 4 4-4" />
                      </svg>
                    </span>
                    {/* Just the asset's name — the exact figures (maya, %,
                        units, avg) live in the drill-down below. */}
                    <span className="mt-0.5 min-w-0 max-w-full truncate text-[12px] leading-tight text-black/55 dark:text-white/60">
                      {row.name}
                    </span>
                  </div>
                </div>

                <div className="tile-figure grid shrink-0 grid-cols-[auto_64px] items-center gap-x-2 gap-y-1 text-right sm:grid-cols-[auto_72px] sm:gap-x-4">
                  <div className="num text-[13px] font-semibold text-black/85 dark:text-white/90">
                    <AnimatePresence initial={false}>
                      {visible.value && (
                        <AnimatedFigure keyName="value" inline>
                          <Masked mask="••••">{formatAzn(row.valueAzn)}</Masked>
                        </AnimatedFigure>
                      )}
                    </AnimatePresence>
                  </div>
                  <div className="num text-[13px] text-black/55 dark:text-white/60">
                    <AnimatePresence initial={false}>
                      {showPrice && (
                        <AnimatedFigure keyName="price" inline>
                          {row.priceText}
                        </AnimatedFigure>
                      )}
                    </AnimatePresence>
                  </div>

                  <div className="flex justify-end">
                    <AnimatePresence initial={false}>
                      {showTotal && (
                        <AnimatedFigure keyName="totalChange">
                          <ChangeBadge
                            pct={row.totalPnlPct ?? 0}
                            amountAzn={row.totalPnlAzn}
                            mode={
                              row.totalPnlPct == null
                                ? "amount"
                                : (totalMode[row.key] ?? "pct")
                            }
                            onToggle={
                              row.totalPnlPct == null
                                ? undefined
                                : () => flipMode(setTotalMode, row.key)
                            }
                          />
                        </AnimatedFigure>
                      )}
                    </AnimatePresence>
                  </div>
                  <div className="flex items-center justify-end gap-1">
                    <AnimatePresence initial={false}>
                      {showDay && (
                        <AnimatedFigure keyName="dayChange">
                          <ChangeBadge
                            pct={row.dayChangePct as number}
                            amountAzn={row.dayChangeAzn}
                            mode={dayMode[row.key] ?? "pct"}
                            onToggle={() => flipMode(setDayMode, row.key)}
                            variant="outlined"
                          />
                        </AnimatedFigure>
                      )}
                    </AnimatePresence>
                    {showDay && row.sessionMode ? (
                      <span
                        className={`inline-flex shrink-0 ${EXTENDED_META[row.sessionMode].iconTint}`}
                        title={`${EXTENDED_META[row.sessionMode].label} — seans hərəkəti daxildir`}
                      >
                        {EXTENDED_META[row.sessionMode].icon}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Detail drill-down — the exact figures the collapsed row
                  rounds or omits, in the AllocationList panel style. */}
              <AnimatePresence initial={false}>
                {isOpen && (
                  <m.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.22, ease: "easeOut" }}
                    className="overflow-hidden"
                  >
                    <div className="mt-3 flex flex-col gap-4 rounded-[14px] bg-black/5 p-4 dark:bg-white/[0.07]">
                      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                        <Fact label="Ədəd">
                          <Masked mask="••">{formatUnits(row.units)}</Masked>
                        </Fact>
                        {row.mayaAzn != null && (
                          <Fact label="Ödənilən məbləğ">
                            <Masked mask="••••">{formatAzn(row.mayaAzn)}</Masked>
                          </Fact>
                        )}
                        {row.avgText && (
                          <Fact label="Ortalama alış qiyməti">{row.avgText}</Fact>
                        )}
                        {row.totalPnlAzn != null && (
                          <Fact label="Ümumi dəyişim">
                            <Change amount={row.totalPnlAzn} pct={row.totalPnlPct} />
                          </Fact>
                        )}
                        {row.dayChangeAzn != null && (
                          <Fact label="Günlük dəyişim">
                            <Change amount={row.dayChangeAzn} pct={row.dayChangePct} />
                          </Fact>
                        )}
                        {totalValue > 0 && (
                          <Fact label="Portfel payı">
                            {formatGrouped((row.valueAzn / totalValue) * 100, 1)}%
                          </Fact>
                        )}
                      </dl>
                      {availableSparkRanges([row.sparks]).length > 0 ? (
                        <div className="flex flex-col gap-3">
                          <div>
                            <SparkRangeToggle
                              value={sparkRange}
                              onChange={pickSparkRange}
                            />
                          </div>
                          {sparkSeries && sparkSeries.length > 1 ? (
                            <HoldingDetailChart
                              id={`asset-detail-${row.key}`}
                              values={sparkSeries}
                              avgPrice={row.avgPrice}
                              up={
                                sparkRange === "day" && row.dayChangePct != null
                                  ? row.dayChangePct >= 0
                                  : null
                              }
                              format={row.formatPrice}
                            />
                          ) : (
                            <p className="text-[12px] text-black/55 dark:text-white/60">
                              Bu dövr üçün qiymət məlumatı yoxdur.
                            </p>
                          )}
                        </div>
                      ) : null}
                    </div>
                  </m.div>
                )}
              </AnimatePresence>
            </li>
          );
        })}
      </ul>

      {showBuyHint && (
        <p className="text-[12px] leading-relaxed text-black/55 dark:text-white/60">
          SPY, IBIT, GLDM və SIVR — İRF paylarından ayrı saxlanılan şəxsi ETF
          aktivləri. Almaq və ya satmaq üçün İsmayıl ilə əlaqə saxlayın —
          sifarişlər şifahi qəbul olunur.
        </p>
      )}
    </div>
  );
}
