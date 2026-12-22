"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { FoldChevron } from "@/components/FoldCard";

// The holdings lists' one "Görünüş" button (Aktivlərim, Fond portfeli):
// every view choice folds behind it, so the list itself starts right under
// the card's title.

/** Pass OptionLabel / choices pairs as children: a two-column grid from sm. */
export function ViewOptions({
  note,
  children,
}: {
  /** A choice worth naming while the panel is closed (the active sort). */
  note?: string | null;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition ${
          open || note
            ? "border-transparent bg-brand-green/15 text-brand-green-deep dark:text-emerald-400"
            : "border-black/10 text-black/60 hover:text-black/85 dark:border-white/15 dark:text-white/65 dark:hover:text-white/90"
        }`}
      >
        Görünüş{note ? ` · ${note}` : ""}
        <FoldChevron className={open ? "rotate-180" : ""} />
      </button>
      {open ? (
        <div
          id={id}
          className="mt-2.5 grid grid-cols-1 items-center gap-x-3 gap-y-1.5 rounded-[14px] bg-black/5 p-3.5 dark:bg-white/[0.07] sm:grid-cols-[88px_minmax(0,1fr)] sm:gap-y-2.5"
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function OptionLabel({ children }: { children: ReactNode }) {
  return (
    <span className="text-[12px] text-black/55 dark:text-white/60">{children}</span>
  );
}

export function OptionChip({
  on,
  onClick,
  title,
  children,
}: {
  on: boolean;
  onClick: () => void;
  title?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      title={title}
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

// The mini charts behind the rows are off until the viewer asks for them
// (İsmayıl, 2026-12: no graph on every surface); one choice for both lists,
// remembered on the device. An opened row always has its own, larger chart.
const MINI_CHART_KEY = "irf-mini-qrafik";

export function useMiniCharts(): [boolean, () => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    try {
      if (window.localStorage.getItem(MINI_CHART_KEY) === "1") setOn(true);
    } catch {
      // Blocked storage: the default stands.
    }
  }, []);
  const toggle = () => {
    const next = !on;
    setOn(next);
    try {
      window.localStorage.setItem(MINI_CHART_KEY, next ? "1" : "0");
    } catch {
      // Not persisted: off again on the next visit.
    }
  };
  return [on, toggle];
}
