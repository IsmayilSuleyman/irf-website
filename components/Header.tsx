"use client";

import Link from "next/link";
import { m } from "framer-motion";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/Logo";
import { IsmayilBankMark } from "@/components/IsmayilBankLogo";
import { NotificationsBell } from "@/components/NotificationsBell";
import { ThemeButton } from "@/components/ThemeToggle";
import { PrivacyToggle } from "@/components/PrivacyToggle";
import { LogoutButton } from "@/components/LogoutButton";
import { SettingsButton } from "@/components/SettingsButton";
import { HEADER_DIVIDER, ICON_BTN } from "@/components/iconButton";
import { FUND_TABS } from "@/components/fundTabs";
import { usePendingNav } from "@/components/usePendingNav";

// The Rifah Fondu header (dashboard + market + settings). One row: the logo,
// from lg up the three places as text tabs (Portfelim · Bazar · Fond), and a
// cluster of round icon buttons on the right —
//   date · bell · theme · eye | İsmayılBank · settings · exit · account
// Below lg the glass dock does the navigation, the İsmayılBank switch
// included, so the cluster drops those. The gear (admin only) opens
// Tənzimləmələr. No bottom border: the blurred background alone marks the
// edge. Sticky from sm up; on phones it scrolls away with the page.

function HeaderTabs({ fundView }: { fundView: boolean }) {
  const pathname = usePathname();
  const { pendingHref, go } = usePendingNav();
  return (
    <nav
      aria-label="Bölmələr"
      className="ml-2 mr-auto hidden items-center gap-0.5 lg:flex"
    >
      {FUND_TABS.map((tab) => {
        const here = tab.isActive(pathname, fundView ? "fund" : null);
        const current = pendingHref ? tab.href === pendingHref : here;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            onClick={go(tab.href, here)}
            aria-current={current ? "page" : undefined}
            className={`relative flex h-9 items-center rounded-full px-3.5 text-sm transition ${
              current
                ? "bg-brand-green/10 font-semibold text-brand-green-deep dark:bg-emerald-400/15 dark:text-emerald-400"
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

export function Header({
  dateLabel,
  isFamily = true,
  fundView,
  privacy = false,
  initials,
  settings = false,
}: {
  dateLabel: string;
  /** false for an external member on /market: the logo leads back to his
   *  bank page instead of the family portfolio, and there is no portal. */
  isFamily?: boolean;
  /** Which dashboard view is on, for the tabs' lit state. */
  fundView?: boolean;
  /** Show the hide-amounts eye (needs a PrivacyProvider above). */
  privacy?: boolean;
  /** Viewer's initials for the account button (→ /portal). */
  initials?: string | null;
  /** The viewer is the admin: show the gear that opens Tənzimləmələr. */
  settings?: boolean;
}) {
  return (
    <m.header
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="relative z-40 -mx-6 mb-6 bg-white/70 px-6 backdrop-blur-md dark:bg-[#121915]/75 sm:sticky sm:top-0 sm:mb-8"
    >
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 py-3.5 sm:py-4">
        <Link
          href={isFamily ? "/dashboard" : "/bank"}
          aria-label={isFamily ? "İRF portfelinə keç" : "İsmayılBank hesabına keç"}
          className="w-[128px] shrink-0 sm:w-[170px]"
        >
          <Logo width={170} priority />
        </Link>
        {isFamily ? <HeaderTabs fundView={fundView ?? false} /> : null}

        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
          <span className="num mr-1 hidden text-xs text-black/45 dark:text-white/50 lg:inline">
            {dateLabel}
          </span>
          <NotificationsBell />
          <ThemeButton />
          {privacy ? <PrivacyToggle size="header" /> : null}

          <span aria-hidden className={HEADER_DIVIDER} />
          {/* Below lg the dock carries this switch. */}
          <Link
            href="/bank"
            aria-label="İsmayılBank hesabına keç"
            title="İsmayılBank"
            className={`${ICON_BTN} max-lg:hidden`}
          >
            <IsmayilBankMark size={18} />
          </Link>
          {settings ? (
            // With the eye (dashboard) the gear is a desktop button; phones
            // reach settings from the pages without the eye
            // (Bazar) and from the line under İdarəetmə on /bank.
            <SettingsButton className={privacy ? "hidden sm:inline-flex" : ""} />
          ) : null}
          <LogoutButton />
          {isFamily && initials ? (
            <Link
              href="/portal"
              aria-label="Portal — İRF və İsmayılBank arasında seç"
              title="Portal"
              className={`${ICON_BTN} hidden text-[11px] font-bold tracking-[0.06em] sm:inline-flex`}
            >
              {initials}
            </Link>
          ) : null}
        </div>
      </div>
    </m.header>
  );
}
