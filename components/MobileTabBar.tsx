"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { IsmayilBankMark } from "@/components/IsmayilBankLogo";
import { FUND_TABS, TAB_STROKE, type NavTab } from "@/components/fundTabs";
import { usePendingNav } from "@/components/usePendingNav";

// The phone dock, rendered once in the root layout: a floating Leobank-style
// glass pill (İsmayıl's reference). Two docks, chosen by the route:
//   · Rifah Fondu pages: Portfelim · Bazar · Fond, where Fond opens the
//     Ümumfond view (?view=fund). Shown below lg, where the header's text
//     tabs take over;
//   · İsmayılBank pages: Hesabım · Hesabla · İstiqraz, in the bank's blue
//     (phones only, the bank's desktop pages carry their own buttons).
// Both end, behind a hairline, with the switch to the other house (İsmayıl,
// 2026-12: "let's put the button that lets you move from the Bank to Fund
// and vice versa to the navigation panel below").
// It hides itself on public pages (welcome/login/portal). An external member
// (lib/access.ts) has no Portfel: the gated pages mark themselves with
// data-access-scope="external" and globals.css hides the /dashboard links
// via :has() — the layout itself never reads the session (that would put a
// token refresh on every public page).

export function isAppRoute(pathname: string): boolean {
  // /settings (Tənzimləmələr, admin only) wears the fund header, so it gets
  // the fund dock too — no tab is lit there.
  return [
    "/dashboard",
    "/market",
    "/bank",
    "/bonds",
    "/ismayilbank",
    "/settings",
  ].some((p) => pathname.startsWith(p));
}

export function isBankRoute(pathname: string): boolean {
  return ["/bank", "/bonds", "/ismayilbank"].some((p) => pathname.startsWith(p));
}

const BANK_TABS: NavTab[] = [
  {
    key: "hesabim",
    href: "/bank",
    label: "Hesabım",
    isActive: (p) => p.startsWith("/bank"),
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" {...TAB_STROKE} aria-hidden>
        <path d="M3 9.5 12 4l9 5.5" />
        <path d="M5 10v8m4.5-8v8m5-8v8M19 10v8" />
        <path d="M3 20h18" />
      </svg>
    ),
  },
  {
    key: "hesabla",
    href: "/ismayilbank",
    label: "Hesabla",
    isActive: (p) => p.startsWith("/ismayilbank"),
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" {...TAB_STROKE} aria-hidden>
        <rect x="4" y="2" width="16" height="20" rx="2" />
        <path d="M8 6h8M8 11h2M12 11h2M16 11h.01M8 15h2M12 15h2M16 15h.01M8 19h6" />
      </svg>
    ),
  },
  {
    key: "istiqraz",
    href: "/bonds",
    label: "İstiqraz",
    isActive: (p) => p.startsWith("/bonds"),
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" {...TAB_STROKE} aria-hidden>
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 7h8M8 11h8M8 15h4" />
        <circle cx="16" cy="16.5" r="1.6" />
      </svg>
    ),
  },
];

export function MobileTabBar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { pendingHref, go } = usePendingNav();
  if (!isAppRoute(pathname)) return null;

  const bank = isBankRoute(pathname);
  const tabs = bank ? BANK_TABS : FUND_TABS;
  const view = searchParams.get("view");
  const activeTone = bank
    ? "text-bank-blue dark:text-blue-400"
    : "text-brand-green-deep dark:text-emerald-400";

  const upTo = bank ? "sm:hidden" : "lg:hidden";
  const other = bank
    ? { href: "/dashboard", label: "Fond", name: "İRF portfelinə keç" }
    : { href: "/bank", label: "Bank", name: "İsmayılBank hesabına keç" };
  const item =
    "relative z-[1] flex flex-col items-center justify-center gap-1 rounded-full text-[10px] font-semibold uppercase transition max-[374px]:tracking-[0.03em]";

  return (
    <>
      {/* In-flow spacer so page content can scroll clear of the floating dock. */}
      <div aria-hidden className={`h-24 ${upTo}`} />
      <nav
        aria-label="Əsas naviqasiya"
        data-tone={bank ? "bank" : "fund"}
        className={`mobile-tab-bar glass-dock fixed inset-x-3.5 bottom-[calc(env(safe-area-inset-bottom)+0.875rem)] z-40 mx-auto flex h-16 max-w-[460px] items-stretch gap-0.5 rounded-full p-1.5 ${upTo}`}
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
              className={`${item} flex-1 tracking-[0.1em] ${
                current
                  ? `${activeTone} bg-[var(--dock-on)] shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_2px_10px_rgba(0,0,0,0.08)]`
                  : "text-black/60 dark:text-white/60"
              }`}
            >
              <NavIcon busy={pendingHref === tab.href}>{tab.icon}</NavIcon>
              {tab.label}
            </Link>
          );
        })}
        <Link
          href={other.href}
          onClick={go(other.href, false)}
          aria-label={other.name}
          className={`${item} ml-1.5 w-[62px] shrink-0 tracking-[0.08em] text-black/85 before:absolute before:-left-1 before:top-1/2 before:h-[30px] before:w-px before:-translate-y-1/2 before:bg-black/10 dark:text-white/90 dark:before:bg-white/20 max-[374px]:w-[52px]`}
        >
          <NavIcon busy={pendingHref === other.href}>
            {bank ? (
              <img
                src="/images/irf-mark.png"
                alt=""
                aria-hidden
                className="h-5 w-5"
              />
            ) : (
              <IsmayilBankMark size={20} />
            )}
          </NavIcon>
          {other.label}
        </Link>
      </nav>
    </>
  );
}

/** The tab's icon, ringed while its page is on the way. */
function NavIcon({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <span className="relative grid h-5 w-5 place-items-center">
      {children}
      {busy ? (
        <span
          aria-hidden
          className="pointer-events-none absolute -inset-1.5 animate-spin rounded-full border-2 border-transparent border-t-current"
        />
      ) : null}
    </span>
  );
}
