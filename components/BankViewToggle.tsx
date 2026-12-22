"use client";

import { usePathname, useRouter } from "next/navigation";

/**
 * Switch that flips the /bank page between the personal account view and the
 * whole-bank transparency view. The mode is encoded in the URL (`?view=bank`)
 * so the server component re-renders with the right dataset and the state
 * survives refreshes and is shareable. /bank has no other query params, so
 * toggling off simply clears the search string.
 */
export function BankViewToggle({ active }: { active: boolean }) {
  const router = useRouter();
  const pathname = usePathname();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      aria-label="Ümumbank baxışı"
      onClick={() =>
        router.push(active ? pathname : `${pathname}?view=bank`, {
          scroll: false,
        })
      }
      className="group inline-flex min-h-[36px] shrink-0 items-center gap-2"
    >
      <span
        className={`text-[13px] font-semibold transition-colors ${
          active
            ? "text-bank-blue dark:text-blue-400"
            : "text-black/60 group-hover:text-black/85 dark:text-white/65 dark:group-hover:text-white/90"
        }`}
      >
        Ümumbank
      </span>
      <span
        aria-hidden
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
          active
            ? "bg-bank-blue"
            : "bg-black/20 group-hover:bg-black/30 dark:bg-white/20 dark:group-hover:bg-white/30"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
            active ? "translate-x-[18px]" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  );
}
