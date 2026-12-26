"use client";

import { useEffect, useRef } from "react";
import { startSnowfall, type SnowTheme } from "@/components/season/snowfall";
import { startSnowCaps } from "@/components/season/snowCaps";
import { useSnowSwitch } from "@/components/season/useSeason";
import "@/components/season/season.css";

const themeNow = (): SnowTheme =>
  document.documentElement.classList.contains("dark") ? "dark" : "light";

/**
 * The winter behind the whole site: the falling snow, the snow lying on the
 * cards, and html[data-season], which season.css hangs everything on. Loaded
 * only during the season (see Season.tsx).
 */
export default function Winter() {
  const back = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const { on } = useSnowSwitch();

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.season = "new-year";
    return () => {
      delete root.dataset.season;
    };
  }, []);

  useEffect(() => {
    if (!on) return;
    const caps = startSnowCaps();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let fall: ReturnType<typeof startSnowfall> | null = null;

    // Nothing falls behind the night scene, which covers the whole page.
    const covered = () => "night" in document.documentElement.dataset;
    const start = () => {
      fall?.stop();
      fall =
        still.matches || covered() || !back.current
          ? null
          : startSnowfall(
              { back: back.current, front: front.current },
              { theme: themeNow(), ledges: caps.ledges },
            );
    };
    start();
    still.addEventListener("change", start);

    let theme = themeNow();
    let resting = covered();
    const pageWatch = new MutationObserver(() => {
      if (resting !== covered()) {
        resting = covered();
        start();
      }
      if (theme !== themeNow()) {
        theme = themeNow();
        fall?.setTheme(theme);
      }
    });
    pageWatch.observe(document.documentElement, {
      attributeFilter: ["class", "data-night"],
    });

    return () => {
      still.removeEventListener("change", start);
      pageWatch.disconnect();
      fall?.stop();
      caps.stop();
    };
  }, [on]);

  return (
    <>
      <canvas ref={back} aria-hidden className="season-sky" />
      <canvas ref={front} aria-hidden className="season-sky season-sky-front" />
    </>
  );
}
