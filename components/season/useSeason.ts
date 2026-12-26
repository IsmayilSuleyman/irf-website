"use client";

import { useSyncExternalStore } from "react";
import { seasonAt, type Season } from "@/lib/season";

const HOUR_MS = 3_600_000;

// One clock for every seasonal part of the page. It sleeps until the season
// next changes (an hour at most, in case the device slept through it), so for
// eleven months it costs one comparison an hour.
let season: Season | null = null;
let timer = 0;
const watchers = new Set<() => void>();

function check() {
  window.clearTimeout(timer);
  const now = Date.now();
  const next = seasonAt(now);
  if (
    next?.year !== season?.year ||
    next?.phase !== season?.phase ||
    next?.greeting !== season?.greeting
  ) {
    season = next;
    watchers.forEach((f) => f());
  }
  const untilNewYear = next ? next.newYearMs - now : 0;
  timer = window.setTimeout(
    check,
    untilNewYear > 0 ? Math.min(untilNewYear, HOUR_MS) : HOUR_MS,
  );
}

function watch(f: () => void) {
  watchers.add(f);
  if (watchers.size === 1) {
    check();
    document.addEventListener("visibilitychange", check);
  }
  return () => {
    watchers.delete(f);
    if (watchers.size > 0) return;
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", check);
  };
}

/**
 * The New Year season right now, or null. Always null on the server and while
 * hydrating, so nothing seasonal can disagree with the served HTML.
 */
export function useSeason(): Season | null {
  return useSyncExternalStore(
    watch,
    () => season,
    () => null,
  );
}

// Snow on or off, remembered on this device.
const KEY = "irf-snow";
const listeners = new Set<() => void>();
let choice: boolean | null = null;

function snowOn(): boolean {
  if (choice === null) {
    try {
      choice = localStorage.getItem(KEY) !== "off";
    } catch {
      choice = true;
    }
  }
  return choice;
}

export function useSnowSwitch(): { on: boolean; toggle: () => void } {
  const on = useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    snowOn,
    () => true,
  );
  const toggle = () => {
    choice = !snowOn();
    try {
      if (choice) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, "off");
    } catch {
      // Private mode: the choice lasts as long as the page.
    }
    listeners.forEach((f) => f());
  };
  return { on, toggle };
}
