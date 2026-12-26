"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { NightCity, NightSky, waterline } from "@/components/season/BakuNight";
import { startFireworks, type Fireworks } from "@/components/season/fireworks";
import type { SeasonTone } from "@/components/season/Season";
import { startSnowfall } from "@/components/season/snowfall";
import { useSnowSwitch } from "@/components/season/useSeason";
import { countdownParts } from "@/lib/season";
import "@/components/season/season.css";

/** The rocket that becomes the year needs this long to climb. */
const FUSE_MS = 1300;
/** Opened by itself, the scene also leaves by itself. */
const AUTO_LEAVE_MS = 22_000;
const FADE_MS = 500;

/**
 * The night over Baku, full screen, with fireworks over it for as long as it
 * is open. Before midnight it counts down under falling snow; at midnight the
 * year is written in the sky and the show grows. A press anywhere on the sky
 * sends a shell there.
 */
export default function MidnightShow({
  tone,
  year,
  newYearMs,
  auto,
  onMidnight,
  onClose,
}: {
  tone: SeasonTone;
  year: number;
  newYearMs: number;
  /** Opened by the clock rather than by a press. */
  auto: boolean;
  onMidnight: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const glow = useRef<HTMLCanvasElement>(null);
  const trails = useRef<HTMLCanvasElement>(null);
  const flakes = useRef<HTMLCanvasElement>(null);
  const yearText = useRef<HTMLHeadingElement>(null);
  const fire = useRef<Fireworks | null>(null);

  // Opened after midnight, the rocket goes up now and the year follows it.
  const [strikesAt] = useState(() => Math.max(newYearMs, Date.now() + FUSE_MS + 300));
  const late = strikesAt !== newYearMs;
  const [now, setNow] = useState(() => Date.now());
  const [leaving, setLeaving] = useState(false);
  const [still] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const { on: snowOn, toggle: toggleSnow } = useSnowSwitch();

  const left = strikesAt - now;
  const struck = left <= 0;
  const seconds = Math.ceil(left / 1000);
  const { days, clock } = countdownParts(left);
  const [hh, mm, ss] = clock.split(":");

  // The browser's own modal: it keeps the focus, Escape and the page behind
  // in order. data-night lets the page's snowfall rest meanwhile.
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    el.focus(); // not its first button, which would wear a focus ring
    document.documentElement.dataset.night = "";
    return () => {
      delete document.documentElement.dataset.night;
      el.close();
    };
  }, []);

  useEffect(() => {
    if (struck) return;
    // On the second, so the figures change when the clock does.
    const id = window.setTimeout(
      () => setNow(Date.now()),
      Math.max(16, (left % 1000 || 1000) + 4),
    );
    return () => window.clearTimeout(id);
  }, [left, struck]);

  useEffect(() => {
    if (!glow.current || !trails.current) return;
    const running = startFireworks(
      { glow: glow.current, trails: trails.current },
      { house: tone === "bank" ? "blue" : "green", waterline, still },
    );
    if (still) return running.stop;
    fire.current = running;
    running.show();
    return () => {
      running.stop();
      fire.current = null;
    };
  }, [still, tone]);

  // The last rocket leaves so that it arrives on the stroke of midnight.
  useEffect(() => {
    const wait = strikesAt - Date.now() - FUSE_MS;
    if (wait < -200) return;
    // setTimeout cannot count further than 24 days; the season is shorter
    // than that, but a wrong clock may not be.
    const id = window.setTimeout(
      () => yearText.current && fire.current?.fuse(yearText.current, FUSE_MS / 1000),
      Math.min(Math.max(0, wait), 2_000_000_000),
    );
    return () => window.clearTimeout(id);
  }, [strikesAt]);

  useEffect(() => {
    if (!struck) return;
    onMidnight();
    if (yearText.current) fire.current?.midnight(yearText.current);
  }, [struck, onMidnight]);

  useEffect(() => {
    if (still || !snowOn || !flakes.current) return;
    const snow = startSnowfall({ back: flakes.current }, { theme: "dark" });
    return snow.stop;
  }, [still, snowOn]);

  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!auto || !struck || touched) return;
    const id = window.setTimeout(() => setLeaving(true), AUTO_LEAVE_MS);
    return () => window.clearTimeout(id);
  }, [auto, struck, touched]);
  useEffect(() => {
    if (!leaving) return;
    const id = window.setTimeout(onClose, still ? 0 : FADE_MS);
    return () => window.clearTimeout(id);
  }, [leaving, onClose, still]);

  const onSky = (e: MouseEvent) => {
    setTouched(true);
    if ((e.target as HTMLElement).closest("button")) return;
    fire.current?.at(e.clientX, e.clientY);
  };

  const lastTen = !struck && !late && seconds <= 10;
  const stage = struck ? "after" : lastTen ? "last" : late ? "wait" : "before";

  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      className="night"
      data-stage={stage}
      data-leaving={leaving || undefined}
      aria-label={struck ? `Yeni iliniz mübarək, ${year}` : "Yeni ilə geri sayım"}
      onCancel={(e) => {
        e.preventDefault();
        setLeaving(true);
      }}
      onClick={onSky}
    >
      <NightSky />
      <canvas ref={glow} aria-hidden className="night-canvas" />
      <canvas ref={trails} aria-hidden className="night-canvas" />
      <NightCity struck={struck} still={still} />
      <canvas ref={flakes} aria-hidden className="night-canvas" />

      <div className="night-words">
        {stage === "before" ? (
          <div className="night-count" role="timer" aria-label={`${days} gün ${clock}`}>
            <p>Yeni ilə qalıb</p>
            <div className="num">
              {(
                [
                  [String(days), "gün"],
                  [hh, "saat"],
                  [mm, "dəqiqə"],
                  [ss, "saniyə"],
                ] as const
              ).map(([value, name]) => (
                <span key={name}>
                  <b>{value}</b>
                  <i>{name}</i>
                </span>
              ))}
            </div>
            {still ? null : <small>Səmaya toxun, fişəng uçsun</small>}
          </div>
        ) : null}
        {lastTen ? (
          <b key={seconds} className="night-ten num" role="timer">
            {seconds}
          </b>
        ) : null}
        {/* Always laid out: the sparks take their places from it. */}
        <div className="night-greeting" aria-hidden={!struck}>
          <h2 ref={yearText} className="num">
            {year}
          </h2>
          <p>Yeni iliniz mübarək!</p>
          <small>Sağlamlıq, sevinc və bol qazanc dolu bir il olsun.</small>
        </div>
      </div>

      <button
        type="button"
        className="night-close"
        aria-label="Bağla"
        title="Bağla"
        onClick={() => setLeaving(true)}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      <button
        type="button"
        role="switch"
        aria-checked={snowOn}
        className="night-snow"
        onClick={toggleSnow}
      >
        Qar yağsın
        <span aria-hidden />
      </button>
    </dialog>
  );
}
