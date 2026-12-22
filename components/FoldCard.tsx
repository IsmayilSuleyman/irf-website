import type { ReactNode } from "react";

/** The small down-arrow every fold in the app shares. */
export function FoldChevron({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 10 6"
      className={`h-1.5 w-2.5 shrink-0 fill-none stroke-current text-black/45 transition-transform dark:text-white/50 ${className}`}
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m1 1 4 4 4-4" />
    </svg>
  );
}

/**
 * A glass card that is one line until opened: the title (plus an optional
 * short status on the right) always shows, the body opens on tap. Native
 * <details>, so server components can use it and it works before hydration.
 */
export function FoldCard({
  title,
  aside,
  defaultOpen = false,
  children,
}: {
  title: ReactNode;
  aside?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="glass group/fold" open={defaultOpen}>
      <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 sm:px-6 [&::-webkit-details-marker]:hidden">
        <h2 className="card-label">{title}</h2>
        <span className="flex shrink-0 items-center gap-3 text-[12px] text-black/55 dark:text-white/60">
          {aside}
          <FoldChevron className="group-open/fold:rotate-180" />
        </span>
      </summary>
      <div className="px-4 pb-4 sm:px-6 sm:pb-6">{children}</div>
    </details>
  );
}

/**
 * The same fold as a row inside a card: a hairline above, a small heading,
 * the detail underneath once opened.
 */
export function FoldRow({
  title,
  aside,
  defaultOpen = false,
  children,
}: {
  title: ReactNode;
  aside?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <details
      className="group/row border-t border-[color:var(--glass-border)]"
      open={defaultOpen}
    >
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 py-2 [&::-webkit-details-marker]:hidden">
        <span className="text-[13px] font-semibold text-black/85 dark:text-white/90">
          {title}
        </span>
        <span className="flex min-w-0 items-center gap-3 text-right text-[12px] text-black/55 dark:text-white/60">
          {aside}
          <FoldChevron className="group-open/row:rotate-180" />
        </span>
      </summary>
      <div className="pb-4">{children}</div>
    </details>
  );
}
