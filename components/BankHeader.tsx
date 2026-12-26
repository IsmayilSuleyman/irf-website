"use client";

import Link from "next/link";
import { m } from "framer-motion";
import { HeaderTabs } from "@/components/HeaderTabs";
import { IsmayilBankLogo } from "@/components/IsmayilBankLogo";
import { NotificationsBell } from "@/components/NotificationsBell";
import { ThemeButton } from "@/components/ThemeToggle";
import { LogoutButton } from "@/components/LogoutButton";
import { SettingsButton } from "@/components/SettingsButton";
import { HEADER_DIVIDER, ICON_BTN } from "@/components/iconButton";
import { SeasonCountdown, SeasonLights } from "@/components/season/Season";

// The İsmayılBank header (/bank, /bonds) — the mirror image of the fund
// header: wordmark on the left, the same round icon cluster on the right —
//   date · bell · theme | Fond · settings · exit · account
// where Fond is the round İRF mark leading back to the family portfolio
// (İsmayıl: "Fond button will be added on the top navigation panel,
// alongside light-dark mode change, exit button, notifications") and the
// gear (admin only, sm+) opens Tənzimləmələr, in the same slot as in the
// fund header. From lg up the bank's places (Hesabım · Hesabla · İstiqraz)
// are text tabs here; below that the dock carries them and the Fond switch.
// No bottom border, like the fund header.

export function BankHeader({
  dateLabel,
  isFamily = true,
  initials,
  settings = false,
}: {
  dateLabel: string;
  /** false for an external member: no İRF link, no portal — /bank is home. */
  isFamily?: boolean;
  /** Viewer's initials for the account button (→ /portal). */
  initials?: string | null;
  /** The viewer is the admin: show the gear that opens Tənzimləmələr. */
  settings?: boolean;
}) {
  return (
    <m.header
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className="relative z-40 bg-white/70 px-4 sm:px-6 backdrop-blur-md dark:bg-[#0c1120]/75 sm:sticky sm:top-0"
    >
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 py-3.5 sm:py-4">
        <Link
          href="/bank"
          aria-label="İsmayılBank hesabına keç"
          className="shrink-0"
        >
          <IsmayilBankLogo size={28} />
        </Link>
        <HeaderTabs tone="bank" />
        <SeasonCountdown tone="bank" />

        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
          <span className="num mr-1 hidden text-xs text-black/45 dark:text-white/50 lg:inline">
            {dateLabel}
          </span>
          <NotificationsBell />
          <ThemeButton />

          <span aria-hidden className={HEADER_DIVIDER} />
          {isFamily ? (
            <Link
              href="/dashboard"
              aria-label="İRF portfelinə keç"
              title="İsmayıl Rifah Fondu"
              // Below lg the dock carries this switch.
              className={`${ICON_BTN} max-lg:hidden`}
            >
              <img
                src="/images/irf-mark.png"
                alt=""
                aria-hidden
                className="h-[18px] w-[18px]"
              />
            </Link>
          ) : null}
          {settings ? (
            // Desktop only: beside the wider bank wordmark a phone row
            // holds four buttons, and a fifth would push Çıxış off a 360px
            // screen. Phones get the line under İdarəetmə on /bank instead.
            <SettingsButton className="hidden sm:inline-flex" />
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
      <SeasonLights tone="bank" />
    </m.header>
  );
}
