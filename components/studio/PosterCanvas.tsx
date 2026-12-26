"use client";

import { useEffect, useRef, useState } from "react";
import {
  loadAssets,
  loadPhoto,
  photoOf,
  resetTextCache,
  setPosterFont,
  type Assets,
} from "@/lib/studio/paint";
import { renderPoster, type RenderReport } from "@/lib/studio/render";
import {
  formatById,
  type FormatId,
  type PosterSpec,
  type StudioData,
} from "@/lib/studio/types";

// Every glyph class the posters use, so one load call pulls each subset
// of the variable Inter the page ships (latin + latin-ext: ə ğ ı ş ₼).
const FONT_SAMPLE = "İRF İsmayılBank 0123456789 əğıöüşç ƏĞIÖÜŞÇ ₼ % − –";
const WEIGHTS = [500, 600, 700, 800, 900];

/**
 * What the renderer needs from the browser: the page's real font stack
 * (next/font's hashed Inter) and the two wordmark cut-outs. `tick` bumps
 * whenever a font finishes loading — text measured against the fallback
 * face is wrong for the real one, so every canvas repaints.
 */
export function usePosterKit(): { assets: Assets | null; tick: number; family: string } {
  const [assets, setAssets] = useState<Assets | null>(null);
  const [tick, setTick] = useState(0);
  const [family, setFamily] = useState("");

  useEffect(() => {
    let alive = true;
    // Posters stay in Inter on every device: the site itself shows SF Pro on
    // Apple ones, whose metrics the poster layout is not tuned for.
    const inter = getComputedStyle(document.documentElement)
      .getPropertyValue("--font-inter")
      .trim();
    const page = getComputedStyle(document.body).fontFamily;
    const stack = inter ? `${inter}, ${page}` : page;
    setPosterFont(stack);
    setFamily(stack);
    const bump = () => {
      resetTextCache();
      if (alive) setTick((t) => t + 1);
    };
    const fonts = document.fonts;
    if (fonts) {
      Promise.all(
        WEIGHTS.map((w) => fonts.load(`${w} 40px ${stack}`, FONT_SAMPLE)),
      ).then(bump, bump);
      fonts.addEventListener("loadingdone", bump);
    }
    loadAssets().then(
      (a) => {
        if (alive) setAssets(a);
      },
      (err) => console.error("[studio] logo load failed:", err),
    );
    return () => {
      alive = false;
      fonts?.removeEventListener("loadingdone", bump);
    };
  }, []);

  return { assets, tick, family };
}

/**
 * Fetches the news pictures the posters on screen use. `tick` moves each
 * time one arrives (or fails), so the canvases showing it repaint.
 */
export function usePhotos(urls: string[]): { tick: number } {
  const [tick, setTick] = useState(0);
  const key = urls.filter(Boolean).join("\n");
  useEffect(() => {
    let alive = true;
    for (const url of new Set(key.split("\n").filter(Boolean))) {
      const before = photoOf(url);
      void loadPhoto(url).then(() => {
        if (alive && photoOf(url) !== before) setTick((t) => t + 1);
      });
    }
    return () => {
      alive = false;
    };
  }, [key]);
  return { tick };
}

/**
 * A live poster. `pixelWidth` is the canvas's real width in device pixels:
 * the format's own width for the main preview (which is also what gets
 * exported), a couple of hundred for a thumbnail. CSS decides how large it
 * is shown.
 */
export function PosterCanvas({
  spec,
  format,
  data,
  assets,
  tick,
  pixelWidth,
  className,
  onReport,
}: {
  spec: PosterSpec;
  format: FormatId;
  data: StudioData;
  assets: Assets | null;
  tick: number;
  pixelWidth: number;
  className?: string;
  /** Told after every paint how it went. Must be a stable function. */
  onReport?: (report: RenderReport) => void;
}) {
  const own = useRef<HTMLCanvasElement | null>(null);
  const fmt = formatById(format);
  const w = Math.max(1, Math.round(pixelWidth));
  const h = Math.max(1, Math.round((pixelWidth * fmt.h) / fmt.w));

  useEffect(() => {
    const canvas = own.current;
    if (!canvas) return;
    // One paint per frame at most: typing fires a render per keystroke.
    const id = requestAnimationFrame(() => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const report = renderPoster(ctx, spec, fmt, data, assets, w / fmt.w);
      onReport?.(report);
    });
    return () => cancelAnimationFrame(id);
  }, [spec, fmt, data, assets, tick, w, h, onReport]);

  return (
    <canvas
      ref={own}
      width={w}
      height={h}
      className={className}
      aria-hidden
    />
  );
}
