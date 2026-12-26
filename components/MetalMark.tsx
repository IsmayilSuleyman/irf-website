// The site's one bullion mark: three stacked bars, yellow for gold and gray
// for silver. The colour tells the two apart, so a mark always sits beside
// its name or ticker.

export type Metal = "gold" | "silver";

/** The bars alone, for a 24×24 stroked svg (SectorIcon draws them too). */
export const METAL_BARS = (
  <>
    <path d="M9.8 7.5h4.4l1.5 5H8.3z" />
    <path d="M4.6 14.5H9l1.5 5H3.1z" />
    <path d="M15 14.5h4.4l1.5 5h-7.4z" />
  </>
);

const TONE: Record<Metal, string> = {
  gold: "text-yellow-600 dark:text-yellow-500",
  silver: "text-slate-500 dark:text-slate-300",
};

const DISC: Record<Metal, string> = {
  gold: "bg-yellow-500/20 dark:bg-yellow-500/15",
  silver: "bg-slate-400/20 dark:bg-slate-300/15",
};

const FUND_METALS: Record<string, Metal> = { GLDM: "gold", SIVR: "silver" };

/** The metal behind a fund ticker or an asset key ("gold"), else null. */
export function metalOf(key: string | null | undefined): Metal | null {
  if (key === "gold" || key === "silver") return key;
  return FUND_METALS[(key ?? "").trim().toUpperCase()] ?? null;
}

/** Background of the round chip a mark sits on: the metal's own tint, or
 *  the neutral gray every other mark uses. */
export function markDisc(key: string | null | undefined): string {
  const metal = metalOf(key);
  return metal ? DISC[metal] : "bg-black/5 dark:bg-white/10";
}

export function MetalMark({
  metal,
  className = "h-3.5 w-3.5",
}: {
  metal: Metal;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${TONE[metal]} ${className}`}
      aria-hidden
    >
      {METAL_BARS}
    </svg>
  );
}
