"use client";

import type { ReactNode } from "react";
import { useTheme, type ThemeMode } from "@/components/ThemeToggle";
import { CARD, CARD_TITLE, EYEBROW, HINT } from "@/components/settings/ui";

// Tənzimləmələr → Görünüş. The header's round button flips light ↔ dark;
// this card adds the third choice — hand the decision back to the device.
// Both drive the same useTheme, so they always agree.

const ICON = {
  width: 15,
  height: 15,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

const OPTIONS: { mode: ThemeMode; label: string; icon: ReactNode }[] = [
  {
    mode: "light",
    label: "İşıqlı",
    icon: (
      <svg {...ICON}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
      </svg>
    ),
  },
  {
    mode: "dark",
    label: "Qaranlıq",
    icon: (
      <svg {...ICON}>
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </svg>
    ),
  },
  {
    mode: "system",
    label: "Sistem",
    icon: (
      <svg {...ICON}>
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <path d="M8 20h8m-4-4v4" />
      </svg>
    ),
  },
];

const SEGMENT =
  "flex items-center justify-center gap-1.5 rounded-full border px-2 py-2 text-[12px] font-semibold transition";
const SEGMENT_ON =
  "border-brand-green/40 bg-brand-green/10 text-brand-green dark:border-emerald-400/40 dark:bg-emerald-400/10 dark:text-emerald-400";
const SEGMENT_OFF =
  "border-transparent text-black/55 hover:text-black/85 dark:text-white/60 dark:hover:text-white/90";

export function AppearanceCard() {
  const { mode, dark, setMode } = useTheme();

  // Blank (but not collapsed) until mounted: the server can't know the theme.
  const status =
    mode == null
      ? " "
      : mode === "system"
        ? `Sistem — hazırda ${dark ? "qaranlıq" : "işıqlı"}`
        : mode === "dark"
          ? "Qaranlıq tema"
          : "İşıqlı tema";

  return (
    <div className={CARD}>
      <p className={EYEBROW}>Görünüş</p>
      <p className={CARD_TITLE}>{status}</p>

      <div
        role="group"
        aria-label="Görünüş rejimi"
        className="mt-4 grid grid-cols-3 gap-1 rounded-full border border-black/10 bg-black/[0.03] p-1 dark:border-white/15 dark:bg-white/5"
      >
        {OPTIONS.map((o) => {
          const on = mode === o.mode;
          return (
            <button
              key={o.mode}
              type="button"
              aria-pressed={on}
              onClick={(e) => setMode(o.mode, e.currentTarget)}
              className={`${SEGMENT} ${on ? SEGMENT_ON : SEGMENT_OFF}`}
            >
              {o.icon}
              {o.label}
            </button>
          );
        })}
      </div>

      <p className={`${HINT} mt-3`}>
        Seçim bu cihazda yadda qalır. «Sistem» cihazın öz işıqlı/qaranlıq
        rejiminə uyğunlaşır.
      </p>
    </div>
  );
}
