"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { usePathname } from "next/navigation";
import { isAppRoute } from "@/components/MobileTabBar";
import { ICON_BTN } from "@/components/iconButton";
import { switchThemeFrom } from "@/components/themeDroplet";

// Light/dark switching. The initial theme is applied before paint by the
// inline script in app/layout.tsx; the controls here change the class and
// persist the choice. Three faces of one control:
//   · ThemeButton — the round header-cluster button on the app pages
//     (fund header, bank header, the calculator's top bar, the studio's):
//     one tap flips light ↔ dark;
//   · ThemeToggle — the floating corner switch, now only for the public
//     pages (welcome / login / portal / register) that have no header
//     cluster to carry it;
//   · the Görünüş card in Tənzimləmələr (components/settings), which also
//     offers "Sistem" — follow the device again.
// They share useTheme, and a window event keeps every mounted control in
// step when one of them changes the theme.

/** What is stored: an explicit choice, or nothing ("system"). */
export type ThemeMode = "light" | "dark" | "system";

const THEME_EVENT = "irf:theme";
const STORAGE_KEY = "theme";

// Private-mode storage can refuse writes. The choice then lives here for
// the life of the page, so the controls still agree with what is on screen.
let unsavedMode: ThemeMode | null = null;

function currentMode(): ThemeMode {
  if (unsavedMode) return unsavedMode;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === "dark" || stored === "light" ? stored : "system";
  } catch {
    return "system";
  }
}

const systemPrefersDark = () =>
  window.matchMedia("(prefers-color-scheme: dark)").matches;

/** Apply a theme choice and remember it (same rule as the init script). When
 *  the look actually changes, it spreads out of `origin`, the pressed button. */
export function setThemeMode(mode: ThemeMode, origin: Element | null = null) {
  const dark = mode === "dark" || (mode === "system" && systemPrefersDark());
  try {
    if (mode === "system") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, mode);
    unsavedMode = null;
  } catch {
    unsavedMode = mode;
  }
  const apply = () => {
    document.documentElement.classList.toggle("dark", dark);
    // Flushed, so the icons are already the new ones when the browser takes
    // its picture of the new theme.
    flushSync(() => window.dispatchEvent(new Event(THEME_EVENT)));
  };
  if (document.documentElement.classList.contains("dark") === dark) apply();
  else switchThemeFrom(origin, apply);
}

export function useTheme() {
  // null until mounted so the icon never disagrees with the real class
  // (the server doesn't know the theme).
  const [state, setState] = useState<{ dark: boolean; mode: ThemeMode } | null>(
    null,
  );

  useEffect(() => {
    const read = () =>
      setState({
        dark: document.documentElement.classList.contains("dark"),
        mode: currentMode(),
      });
    read();

    // On "Sistem" the page follows the device live, not only on reload.
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = () => {
      if (currentMode() !== "system") return;
      document.documentElement.classList.toggle("dark", media.matches);
      read();
    };

    window.addEventListener(THEME_EVENT, read);
    media.addEventListener("change", onSystemChange);
    return () => {
      window.removeEventListener(THEME_EVENT, read);
      media.removeEventListener("change", onSystemChange);
    };
  }, []);

  const toggle = (e: MouseEvent<HTMLElement>) => {
    const next = !document.documentElement.classList.contains("dark");
    setThemeMode(next ? "dark" : "light", e.currentTarget);
  };

  return {
    dark: state?.dark ?? null,
    mode: state?.mode ?? null,
    toggle,
    setMode: setThemeMode,
  };
}

function ThemeIcon({ dark, size }: { dark: boolean | null; size: number }) {
  if (dark === null) return null;
  return dark ? (
    // Sun — shown in dark mode (tap to go light)
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  ) : (
    // Moon — shown in light mode (tap to go dark)
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

/** Header-cluster theme button (the app pages). */
export function ThemeButton() {
  const { dark, toggle } = useTheme();
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "İşıqlı temaya keç" : "Qaranlıq temaya keç"}
      title={dark ? "İşıqlı tema" : "Qaranlıq tema"}
      className={ICON_BTN}
    >
      <ThemeIcon dark={dark} size={16} />
    </button>
  );
}

/** Floating corner switch — public pages only; app pages carry ThemeButton. */
export function ThemeToggle() {
  const pathname = usePathname();
  const { dark, toggle } = useTheme();
  // /studio has ThemeButton in its own top bar, and its corner belongs to
  // the phone's floating poster preview.
  if (isAppRoute(pathname) || pathname.startsWith("/studio")) return null;

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "İşıqlı temaya keç" : "Qaranlıq temaya keç"}
      className="fixed bottom-5 right-5 z-50 flex h-11 w-11 items-center justify-center rounded-full border border-black/10 bg-white/80 text-black/55 shadow-glass backdrop-blur-md transition hover:-translate-y-0.5 hover:text-black/85 dark:border-white/15 dark:bg-white/10 dark:text-white/65 dark:hover:text-white/90"
    >
      <ThemeIcon dark={dark} size={18} />
    </button>
  );
}
