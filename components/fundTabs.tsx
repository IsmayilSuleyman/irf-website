import type { ReactNode } from "react";

// The fund side's three places, shared by the desktop header and the phone
// dock so the two can never list different things.

export type NavTab = {
  key: string;
  href: string;
  label: string;
  icon: ReactNode;
  isActive: (pathname: string, view: string | null) => boolean;
};

export const TAB_STROKE = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export const FUND_TABS: NavTab[] = [
  {
    key: "portfelim",
    href: "/dashboard",
    label: "Portfelim",
    isActive: (p, view) => p.startsWith("/dashboard") && view !== "fund",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" {...TAB_STROKE} aria-hidden>
        <path d="M3 17l5-5 4 4 8-8" />
        <path d="M15 8h5v5" />
      </svg>
    ),
  },
  {
    key: "bazar",
    href: "/market",
    label: "Bazar",
    isActive: (p) => p.startsWith("/market"),
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" {...TAB_STROKE} aria-hidden>
        <path d="M7 4v16m0-16L3 8m4-4 4 4" />
        <path d="M17 20V4m0 16 4-4m-4 4-4-4" />
      </svg>
    ),
  },
  {
    key: "fond",
    href: "/dashboard?view=fund",
    label: "Fond",
    isActive: (p, view) => p.startsWith("/dashboard") && view === "fund",
    // A pie chart: the fund's cross mark already sits in the header logo.
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" {...TAB_STROKE} aria-hidden>
        <path d="M21.2 15.9A10 10 0 1 1 8 2.8" />
        <path d="M22 12A10 10 0 0 0 12 2v10z" />
      </svg>
    ),
  },
];
