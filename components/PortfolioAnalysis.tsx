"use client";

import { useState, type ReactNode } from "react";
import { m } from "framer-motion";
import { healthLabel } from "@/lib/momentum";
import { fmtPct } from "@/components/MomentumFactorTable";
import { PillSwitch } from "@/components/PillSwitch";
import { formatGrouped } from "@/lib/portfolio";

// The pie's slot in Fond portfeli: sector pie, momentum strength, the 13W
// comparison with the S&P 500 and the market signals, one tab each. Every
// view keeps the pie's h-72 footprint so switching never shifts the layout.
//
// Copy note: the benchmark is held as the SPY ETF but is named "S&P 500" in
// the UI — shareholders know the index, not the ticker.

const TONE_TEXT = {
  red: "text-brand-red dark:text-red-400",
  amber: "text-amber-700 dark:text-amber-400",
  green: "text-brand-green-deep dark:text-emerald-400",
} as const;

const TONE_PILL = {
  red: "bg-brand-red/15 text-brand-red dark:text-red-400",
  amber: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  green: "bg-brand-green/15 text-brand-green-deep dark:text-emerald-400",
} as const;

export function HealthGauge({ health }: { health: number }) {
  const { label, tone } = healthLabel(health);
  const pct = Math.max(0, Math.min(100, health));
  return (
    <div className="flex h-72 w-full flex-col items-center justify-center gap-5 px-2">
      <span className="text-[13px] font-medium text-black/60 dark:text-white/65">
        Portfelin momentum gücü
      </span>
      <div className="flex items-baseline gap-2.5">
        <span className={`num text-4xl font-semibold ${TONE_TEXT[tone]}`}>
          {formatGrouped(health, 1)}
        </span>
        <span
          className={`rounded-md px-2 py-0.5 text-[12px] font-medium ${TONE_PILL[tone]}`}
        >
          {label}
        </span>
      </div>
      <div className="w-full max-w-[17rem]">
        {/* Band bar: Zəif <50, Orta 50–70, Güclü ≥70, with the portfolio's
            marker on top. */}
        <div className="relative">
          <div className="flex h-2.5 overflow-hidden rounded-full">
            <div className="bg-brand-red/50" style={{ width: "50%" }} />
            <div className="bg-amber-500/50" style={{ width: "20%" }} />
            <div className="bg-brand-green/50" style={{ width: "30%" }} />
          </div>
          <div
            className="absolute -top-1 h-[18px] w-[3px] -translate-x-1/2 rounded-full bg-black/80 dark:bg-white/90"
            style={{ left: `${pct}%` }}
          />
        </div>
        <div className="num relative mt-1.5 h-3.5 text-[12px] text-black/55 dark:text-white/60">
          <span className="absolute left-0">0</span>
          <span className="absolute -translate-x-1/2" style={{ left: "50%" }}>
            50
          </span>
          <span className="absolute -translate-x-1/2" style={{ left: "70%" }}>
            70
          </span>
          <span className="absolute right-0">100</span>
        </div>
      </div>
      <span className="max-w-[17rem] text-center text-[12px] leading-relaxed text-black/55 dark:text-white/60">
        Portfel çəkilərinə görə hesablanmış momentum balı — Zəif &lt;50 · Orta
        50–70 · Güclü ≥70.
      </span>
    </div>
  );
}

export function AlphaCompare({
  portfolioRet,
  spyRet,
}: {
  portfolioRet: number;
  spyRet: number;
}) {
  const alpha = portfolioRet - spyRet;
  const maxAbs = Math.max(Math.abs(portfolioRet), Math.abs(spyRet), 0.0001);
  const bar = (v: number, emphasize: boolean) => (
    <div className="h-2 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
      <div
        className={`h-full rounded-full ${
          v >= 0 ? "bg-brand-green" : "bg-brand-red"
        } ${emphasize ? "" : "opacity-60"}`}
        style={{ width: `${Math.max(3, (Math.abs(v) / maxAbs) * 100)}%` }}
      />
    </div>
  );
  const valueCls = (v: number) =>
    v >= 0 ? TONE_TEXT.green : TONE_TEXT.red;
  return (
    <div className="flex h-72 w-full flex-col items-center justify-center gap-5 px-2">
      <span className="text-[13px] font-medium text-black/60 dark:text-white/65">
        S&amp;P 500 ilə müqayisə (13 həftə)
      </span>
      <div className="flex items-baseline gap-2.5">
        <span className={`num text-4xl font-semibold ${valueCls(alpha)}`}>
          {fmtPct(alpha)}
        </span>
        <span
          className={`rounded-md px-2 py-0.5 text-[12px] font-medium ${
            alpha >= 0 ? TONE_PILL.green : TONE_PILL.red
          }`}
        >
          {alpha >= 0 ? "Üstünlük" : "Geridə"}
        </span>
      </div>
      <div className="flex w-full max-w-[17rem] flex-col gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between text-[12px]">
            <span className="text-black/55 dark:text-white/60">
              Portfel (13 həftə)
            </span>
            <span className={`num font-medium ${valueCls(portfolioRet)}`}>
              {fmtPct(portfolioRet)}
            </span>
          </div>
          {bar(portfolioRet, true)}
        </div>
        <div className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between text-[12px]">
            <span className="text-black/55 dark:text-white/60">
              S&amp;P 500 (13 həftə)
            </span>
            <span className={`num font-medium ${valueCls(spyRet)}`}>
              {fmtPct(spyRet)}
            </span>
          </div>
          {bar(spyRet, false)}
        </div>
      </div>
      <span className="max-w-[17rem] text-center text-[12px] leading-relaxed text-black/55 dark:text-white/60">
        Son 13 həftənin portfel çəkilərinə görə gəliri, S&amp;P 500 ilə
        müqayisədə.
      </span>
    </div>
  );
}

/** The portfolio's readings in one slot, a tab each. */
export function PortfolioAnalysis({
  views,
}: {
  views: { key: string; label: string; content: ReactNode }[];
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const active = views.find((v) => v.key === picked) ?? views[0];
  if (!active) return null;

  return (
    <div className="flex flex-col gap-2">
      {views.length > 1 ? (
        <PillSwitch
          label="Portfelin təhlili"
          options={views}
          value={active.key}
          onChange={setPicked}
          stretch
        />
      ) : null}
      {/* No exit animation: the picked view must never wait for a fade-out. */}
      <m.div
        key={active.key}
        initial={picked ? { opacity: 0 } : false}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.16, ease: "easeOut" }}
      >
        {active.content}
      </m.div>
    </div>
  );
}
