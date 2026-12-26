import { TAB_STROKE, type NavTab } from "@/components/fundTabs";

// The bank side's three places, shared by the desktop header and the dock.
export const BANK_TABS: NavTab[] = [
  {
    key: "hesabim",
    href: "/bank",
    label: "Hesabım",
    // Not lit on /bank/history: a lit tab only scrolls up, and there
    // Hesabım has to lead back.
    isActive: (p) => p.startsWith("/bank") && !p.startsWith("/bank/history"),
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
