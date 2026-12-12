// Shared surface recipes for the Tənzimləmələr cards — the same white
// "İdarəetmə" card the admin panels on /bank and /bonds use, so a panel
// that moved here looks like it did there.

export const CARD =
  "rounded-2xl border border-black/10 bg-white/90 p-5 dark:border-white/10 dark:bg-white/10 sm:p-6";

export const EYEBROW =
  "text-[10px] font-semibold uppercase tracking-[0.18em] text-black/45 dark:text-white/50";

export const CARD_TITLE = "mt-1 text-sm font-medium text-ink dark:text-white/90";

export const HINT = "text-[11px] leading-5 text-black/50 dark:text-white/55";

export const INPUT =
  "num rounded-lg border border-black/10 bg-white/80 px-2.5 py-1.5 text-sm text-ink outline-none dark:border-white/15 dark:bg-white/10 dark:text-white/90";

/** Inner tinted panel (a due payment, a preview table). */
export const INSET =
  "rounded-card border border-black/10 bg-black/[0.02] dark:border-white/10 dark:bg-white/[0.03]";

export const BTN_GREEN =
  "rounded-full bg-brand-green px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-white transition hover:bg-brand-green-deep disabled:opacity-50";

export const BTN_BLUE =
  "rounded-full bg-bank-blue px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-white transition hover:bg-bank-blue-deep disabled:opacity-50";

export const OK_TEXT = "text-xs text-brand-green-deep dark:text-emerald-400";
export const ERROR_TEXT = "text-xs text-status-late dark:text-rose-400";

/** The on/off switch of FounderModeCard, in the fund's green. */
export const switchTrack = (on: boolean) =>
  `relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${
    on ? "bg-brand-green" : "bg-black/15 dark:bg-white/20"
  }`;

export const switchKnob = (on: boolean) =>
  `inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
    on ? "translate-x-[22px]" : "translate-x-0.5"
  }`;
