"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { countdownParts, type Season } from "@/lib/season";
import type { SeasonTone } from "@/components/season/Season";
import "@/components/season/season.css";

const MidnightShow = dynamic(() => import("@/components/season/MidnightShow"), {
  ssr: false,
});

/** The scene opens by itself this long before midnight. */
const LAST_SECONDS_MS = 11_000;
const SEEN_KEY = "irf-new-year";

function seen(year: number): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === String(year);
  } catch {
    return true; // Nothing to remember it with: better never than every time.
  }
}
function markSeen(year: number) {
  try {
    localStorage.setItem(SEEN_KEY, String(year));
  } catch {}
}

/** Someone is filling something in: do not cover the page now. */
const busy = () =>
  document.hidden ||
  !!document.activeElement?.matches("input, textarea, select") ||
  !!document.querySelector("dialog[open], [aria-modal='true']");

/** The time left in its largest whole unit, for the little ball. */
function shortLeft(msLeft: number): [string, string] {
  const s = Math.max(0, Math.ceil(msLeft / 1000));
  if (s >= 86_400) return [String(Math.floor(s / 86_400)), "gün"];
  if (s >= 3600) return [String(Math.floor(s / 3600)), "saat"];
  if (s >= 60) return [String(Math.floor(s / 60)), "dəq"];
  return [String(s), "san"];
}

/**
 * The countdown to the New Year in the header: a glass ball on a thread, or
 * a line of text where a wide screen has the room. It counts days and leaves
 * the running clock to the last one, so the header keeps still. Pressing it
 * opens the night over Baku (MidnightShow); in the last seconds before
 * midnight the scene opens by itself, and in the first days of January once
 * per device for whoever slept through it.
 */
export default function Countdown({
  tone,
  season,
}: {
  tone: SeasonTone;
  season: Season;
}) {
  const before = season.phase === "before";
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState<"tap" | "auto" | null>(null);
  const left = season.newYearMs - now;

  useEffect(() => {
    if (!before) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [before]);

  const lastSeconds = before && left > 0 && left <= LAST_SECONDS_MS;
  useEffect(() => {
    if (lastSeconds && !busy()) setOpen((was) => was ?? "auto");
  }, [lastSeconds]);

  useEffect(() => {
    if (!season.greeting || seen(season.year)) return;
    const id = window.setTimeout(() => {
      if (!busy()) setOpen((was) => was ?? "auto");
    }, 1600);
    return () => window.clearTimeout(id);
  }, [season]);

  const onMidnight = useCallback(() => markSeen(season.year), [season.year]);
  const onClose = useCallback(() => setOpen(null), []);

  const { days, clock } = countdownParts(left);
  const [amount, unit] = shortLeft(left);
  const label = before
    ? `Yeni ilə ${amount} ${unit} qalıb — gecə mənzərəsini aç`
    : "Yeni iliniz mübarək — atəşfəşanlığa bax";

  return (
    <>
      <button
        type="button"
        className="season-count"
        data-tone={tone}
        aria-label={label}
        onClick={() => setOpen("tap")}
      >
        <span aria-hidden className="season-ball">
          {before ? (
            <>
              <b className="num">{amount}</b>
              <i>{unit}</i>
            </>
          ) : (
            <b className="num" data-year>
              {season.year}
            </b>
          )}
        </span>
        <span aria-hidden className="season-line">
          <svg viewBox="-12 -12 24 24" width="15" height="15">
            {[0, 60, 120, 180, 240, 300].map((a) => (
              <path
                key={a}
                transform={`rotate(${a})`}
                d="M0 0V-10.4M0-5.2l3-2.6M0-5.2l-3-2.6"
              />
            ))}
          </svg>
          {before ? (
            <>
              <span>Yeni ilə</span>
              <b className="num">{days > 0 ? `${days} gün` : clock}</b>
            </>
          ) : (
            <b>Yeni iliniz mübarək!</b>
          )}
        </span>
      </button>
      {open ? (
        <MidnightShow
          tone={tone}
          year={season.year}
          newYearMs={season.newYearMs}
          auto={open === "auto"}
          onMidnight={onMidnight}
          onClose={onClose}
        />
      ) : null}
    </>
  );
}
