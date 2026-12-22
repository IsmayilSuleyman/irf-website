"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BANK_TABS } from "@/components/bankTabs";
import { FUND_TABS } from "@/components/fundTabs";
import { usePendingNav } from "@/components/usePendingNav";

/** The header's text tabs from lg up; below that the dock has the same list.
 *  It picks the list itself: tabs carry functions, which a server page
 *  (/ismayilbank) cannot hand to a client component. */
export function HeaderTabs({
  view = null,
  tone = "fund",
}: {
  view?: string | null;
  tone?: "fund" | "bank";
}) {
  const tabs = tone === "bank" ? BANK_TABS : FUND_TABS;
  const pathname = usePathname();
  const { pendingHref, go } = usePendingNav();
  const lit =
    tone === "bank"
      ? "bg-bank-blue/10 font-semibold text-bank-blue dark:bg-blue-400/15 dark:text-blue-400"
      : "bg-brand-green/10 font-semibold text-brand-green-deep dark:bg-emerald-400/15 dark:text-emerald-400";
  return (
    <nav
      aria-label="Bölmələr"
      className="ml-2 mr-auto hidden items-center gap-0.5 lg:flex"
    >
      {tabs.map((tab) => {
        const here = tab.isActive(pathname, view);
        const current = pendingHref ? tab.href === pendingHref : here;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            onClick={go(tab.href, here)}
            aria-current={current ? "page" : undefined}
            className={`relative flex h-9 items-center rounded-full px-3.5 text-sm transition ${
              current
                ? lit
                : "font-medium text-black/60 hover:text-black/85 dark:text-white/65 dark:hover:text-white/90"
            }`}
          >
            {tab.label}
            {pendingHref === tab.href ? (
              <span
                aria-hidden
                className="ml-2 h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
              />
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
