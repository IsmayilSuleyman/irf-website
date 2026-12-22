import { FoldRow } from "@/components/FoldCard";
import type { BankHealth, BankHealthTone } from "@/lib/bankHealth";

// The verdict at the top of Ümumbank baxışı. People read verdicts; the
// figures below are for whoever wants to audit the reasons.

const LEVEL_STYLE = {
  saglam: {
    headline: "text-emerald-700 dark:text-emerald-300",
    badge: "border-emerald-600/40 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/40 dark:bg-emerald-400/10 dark:text-emerald-300",
    glyph: "✓",
  },
  diqqet: {
    headline: "text-amber-700 dark:text-amber-300",
    badge: "border-amber-500/40 bg-amber-400/15 text-amber-700 dark:border-amber-400/40 dark:bg-amber-400/10 dark:text-amber-300",
    glyph: "!",
  },
  gergin: {
    headline: "text-rose-600 dark:text-rose-300",
    badge: "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:border-rose-400/40 dark:bg-rose-400/10 dark:text-rose-300",
    glyph: "✕",
  },
} as const;

const DOT_TONE: Record<BankHealthTone, string> = {
  good: "bg-emerald-400",
  warn: "bg-amber-400",
  bad: "bg-rose-400",
};

export function BankHealthBanner({
  health,
  updatedLabel,
}: {
  health: BankHealth;
  updatedLabel?: string;
}) {
  const style = LEVEL_STYLE[health.level];
  return (
    <section id="veziyyet" className="glass scroll-mt-24 px-4 pt-4 sm:px-6 sm:pt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="card-label">Bankın vəziyyəti</h2>
        {updatedLabel ? (
          <p className="num text-[12px] text-black/55 dark:text-white/60">
            {updatedLabel}
          </p>
        ) : null}
      </div>
      <div className="flex items-center gap-3 py-4">
        <span
          aria-hidden
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-[15px] font-bold ${style.badge}`}
        >
          {style.glyph}
        </span>
        <p
          className={`text-[clamp(1.2rem,3vw,1.45rem)] font-bold leading-tight tracking-[-0.025em] ${style.headline}`}
        >
          {health.title}
        </p>
      </div>
      {health.reasons.length > 0 ? (
        // Good news folds away; a warning says why at once.
        <FoldRow title="Səbəblər" defaultOpen={health.level !== "saglam"}>
          <ul className="space-y-1.5">
            {health.reasons.map((r, i) => (
              <li
                key={i}
                className="flex items-center gap-2.5 text-[13px] leading-5 text-black/70 dark:text-white/80"
              >
                <span
                  aria-hidden
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_TONE[r.tone]}`}
                />
                {r.text}
              </li>
            ))}
          </ul>
        </FoldRow>
      ) : null}
    </section>
  );
}
