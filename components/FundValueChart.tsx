"use client";

import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { usePrivacy } from "@/components/PrivacyProvider";
import { REVEAL_LINE, useChartReveal } from "@/components/useChartReveal";
import { formatAzn, formatGrouped } from "@/lib/portfolio";

// The fund view's own value chart — the "Ümumfond dəyər tarixçəsi comes
// later" promise, delivered from the minutely snapshots: fondun ümumi
// dəyəri over the last day / week / month. The series records the LIVE
// figures (session deltas folded in), so this line is exactly what the
// hero above showed at every minute. From sm up (İsmayıl: "for pc only")
// the longer windows — 3 AY · 6 AY · 1 İL · 5 İL · Bütün — plot the daily
// series the caller derives from the recorded pay prices.

export type FundChartPoint = { label: string; value: number; date: string };

const GREEN = "#16a34a";
const RED = "#dc2626";

const FINE_RANGES = [
  { key: "day", label: "1G" },
  { key: "week", label: "1H" },
  { key: "month", label: "1 AY" },
] as const;

// Windows cut from the daily series, anchored on its newest point.
const LONG_RANGES = [
  { key: "quarter", label: "3 AY", days: 91 },
  { key: "half", label: "6 AY", days: 182 },
  { key: "year", label: "1 İL", days: 365 },
  { key: "five", label: "5 İL", days: 1826 },
  { key: "all", label: "Bütün", days: null },
] as const;

type FineKey = (typeof FINE_RANGES)[number]["key"];
type LongKey = (typeof LONG_RANGES)[number]["key"];
type RangeKey = FineKey | LongKey;

const isFine = (k: RangeKey): k is FineKey =>
  FINE_RANGES.some((r) => r.key === k);

// Hydration-safe Azerbaijani labels (no Intl in a client component);
// Baku is fixed UTC+4.
const AZ_MONTHS_SHORT = [
  "yan", "fev", "mar", "apr", "may", "iyn",
  "iyl", "avq", "sen", "okt", "noy", "dek",
];

function bakuTime(ms: number): string {
  const d = new Date(ms + 4 * 3_600_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

function bakuDate(ms: number): string {
  const d = new Date(ms + 4 * 3_600_000);
  return `${d.getUTCDate()} ${AZ_MONTHS_SHORT[d.getUTCMonth()]}`;
}

function bakuDateYear(ms: number): string {
  const d = new Date(ms + 4 * 3_600_000);
  return `${d.getUTCDate()} ${AZ_MONTHS_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

type Timed = FundChartPoint & { ts: number };

function withTs(points: FundChartPoint[]): Timed[] {
  return points
    .map((p) => ({ ...p, ts: new Date(p.date).getTime() }))
    .filter((p) => Number.isFinite(p.ts))
    .sort((a, b) => a.ts - b.ts);
}

export function FundValueChart({
  tiers,
  daily = [],
}: {
  tiers: { day: FundChartPoint[]; week: FundChartPoint[]; month: FundChartPoint[] };
  /** The fund's daily value series (one point per recorded pay price), for
   *  the long windows; empty hides those buttons. */
  daily?: FundChartPoint[];
}) {
  const { hidden } = usePrivacy();
  const [range, setRange] = useState<RangeKey>("day");

  const dailyTimed = useMemo(() => withTs(daily), [daily]);
  const hasDaily = dailyTimed.length >= 2;

  // A tier can be thinner than its window while the recorder is young —
  // show whatever exists; a fine tier under 2 points falls back to the
  // widest one that has data (then to the daily series).
  const fineFallback: FineKey | null =
    tiers.day.length >= 2
      ? "day"
      : tiers.week.length >= 2
        ? "week"
        : tiers.month.length >= 2
          ? "month"
          : null;
  const activeRange: RangeKey | null = isFine(range)
    ? tiers[range].length >= 2
      ? range
      : (fineFallback ?? (hasDaily ? "all" : null))
    : hasDaily
      ? range
      : fineFallback;

  const timed = useMemo(() => {
    if (activeRange == null) return [] as Timed[];
    if (isFine(activeRange)) return withTs(tiers[activeRange]);
    const def = LONG_RANGES.find((r) => r.key === activeRange)!;
    if (def.days == null) return dailyTimed;
    const lastTs = dailyTimed[dailyTimed.length - 1].ts;
    const cutoff = lastTs - def.days * 86_400_000;
    const sliced = dailyTimed.filter((p) => p.ts >= cutoff);
    return sliced.length >= 2 ? sliced : dailyTimed;
  }, [tiers, dailyTimed, activeRange]);

  const spanMs = timed.length > 1 ? timed[timed.length - 1].ts - timed[0].ts : 0;
  const timeTicks = spanMs > 0 && spanMs <= 50 * 3_600_000;
  const yearTicks = spanMs > 400 * 86_400_000;
  const fineActive = activeRange != null && isFine(activeRange);

  const periodPct = useMemo(() => {
    if (timed.length < 2) return null;
    const open = timed[0].value;
    return open > 0 ? timed[timed.length - 1].value / open - 1 : null;
  }, [timed]);

  // The line wears the pill's polarity — a window that closed down is red.
  const down = periodPct != null && periodPct < 0;
  const trend = down ? RED : GREEN;

  // Draws left to right when it scrolls into view, and again on a new window.
  const reveal = useChartReveal(activeRange ?? "none");

  const fmt = (v: number) => (hidden ? "••••" : formatAzn(v));

  const rangeButton = (key: RangeKey, label: string, extraCls = "") => (
    <button
      key={key}
      type="button"
      onClick={() => setRange(key)}
      aria-pressed={activeRange === key}
      className={`seg ${extraCls}`}
    >
      {label}
    </button>
  );

  if (timed.length < 2) {
    return (
      <div className="glass flex flex-col gap-2 p-4 sm:p-6">
        <h2 className="card-label">Fondun dəyər tarixçəsi</h2>
        <p className="py-8 text-center text-sm text-black/55 dark:text-white/60">
          Qeydlər hər dəqiqə avtomatik toplanır — ilk qrafik bir neçə
          saatdan sonra burada görünəcək.
        </p>
      </div>
    );
  }

  return (
    <div className="glass flex flex-col gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="card-label">Fondun dəyər tarixçəsi</h2>
        {periodPct != null ? (
          <span
            className={`num rounded-md px-2 py-0.5 text-[13px] font-semibold ${
              periodPct >= 0
                ? "bg-brand-green/15 text-brand-green-deep dark:text-emerald-400"
                : "bg-brand-red/15 text-brand-red dark:text-red-400"
            }`}
          >
            {periodPct >= 0 ? "+" : "−"}
            {formatGrouped(Math.abs(periodPct) * 100, 2)}%
          </span>
        ) : null}
      </div>

      <div
        ref={reveal.boxRef}
        className={`relative h-56 sm:h-64 ${reveal.className}`}
        style={reveal.style}
        onPointerDown={reveal.skip}
      >
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={timed} margin={{ top: 6, right: 4, bottom: 0, left: 4 }}>
            <defs>
              <clipPath id={reveal.clipId}>
                <rect data-reveal="" x={-20} y={-20} width={0} height={600} />
              </clipPath>
              <linearGradient id="fundValueFillUp" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={GREEN} stopOpacity={0.24} />
                <stop offset="100%" stopColor={GREEN} stopOpacity={0} />
              </linearGradient>
              <linearGradient id="fundValueFillDown" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={RED} stopOpacity={0.2} />
                <stop offset="100%" stopColor={RED} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="rgba(0,0,0,0.06)" vertical={false} />
            <XAxis
              dataKey="ts"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              stroke="rgba(0,0,0,0.45)"
              tick={{ fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              minTickGap={32}
              tickFormatter={
                timeTicks ? bakuTime : yearTicks ? bakuDateYear : bakuDate
              }
            />
            <YAxis
              hide={hidden}
              orientation="right"
              mirror
              domain={["auto", "auto"]}
              width={1}
              tick={{ fontSize: 10, fill: "rgba(0,0,0,0.4)" }}
              tickLine={false}
              axisLine={false}
              tickCount={4}
              tickFormatter={(v: number) => formatGrouped(v, 0)}
            />
            <Tooltip
              content={({ active, payload }) => {
                const p =
                  active && payload && payload.length > 0
                    ? (payload[0].payload as Timed)
                    : null;
                if (!p) return null;
                return (
                  <div
                    className="rounded-xl px-3.5 py-2.5 text-[12px]"
                    style={{
                      background: "rgba(255,255,255,0.96)",
                      border: "1px solid rgba(0,0,0,0.08)",
                      boxShadow: "0 8px 30px -12px rgba(0,0,0,0.3)",
                    }}
                  >
                    <p className="text-[12px] text-black/55 dark:text-white/60">
                      {fineActive
                        ? `${bakuDate(p.ts)}, ${bakuTime(p.ts)}`
                        : bakuDateYear(p.ts)}
                    </p>
                    <p className="num mt-1 font-semibold text-black dark:text-white/90">
                      {fmt(p.value)}
                    </p>
                  </div>
                );
              }}
            />
            <Area
              type="monotone"
              dataKey="value"
              stroke={trend}
              strokeWidth={2}
              fill={down ? "url(#fundValueFillDown)" : "url(#fundValueFillUp)"}
              activeDot={{ r: 4, stroke: "#fff", strokeWidth: 1.5 }}
              isAnimationActive={false}
              className={REVEAL_LINE}
            />
          </AreaChart>
        </ResponsiveContainer>
        {/* The tip of the line while it draws. */}
        <span
          ref={reveal.dotRef}
          aria-hidden
          className="pointer-events-none absolute -left-1 -top-1 h-2 w-2 rounded-full opacity-0"
          style={{ background: trend, boxShadow: `0 0 0 4px ${trend}33` }}
        />
      </div>
      {/* The long windows are a desktop affordance (İsmayıl: "for pc only"). */}
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto">
        {FINE_RANGES.map((r) => rangeButton(r.key, r.label))}
        {hasDaily
          ? LONG_RANGES.map((r) =>
              rangeButton(r.key, r.label, "hidden sm:inline-block"),
            )
          : null}
      </div>
      <p className="text-[12px] leading-relaxed text-black/55 dark:text-white/60">
        {fineActive
          ? "Hər dəqiqə avtomatik qeyd olunur — seans hərəkətləri daxil olmaqla, heroda gördüyün canlı rəqəmin özü."
          : "Uzun dövrlər gündəlik qeydlərdən qurulur: pay qiyməti × pay sayı, üstünə fondun cari borcu — canlı rəqəmlə eyni əsasda."}
      </p>
    </div>
  );
}
