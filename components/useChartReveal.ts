"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";

// Draws a recharts plot from left to right with a dot riding the line's tip.
// The series and their marks are clipped (`.chart-drawing` in globals.css) to
// a rect that widens; the caller renders that rect via `clipId` and marks its
// lines with REVEAL_LINE / REVEAL_LIVE. Starts once about a third of the plot
// is on screen and replays whenever `playKey` changes. A timer ends it even if
// the browser stops delivering frames, so the chart can never stay hidden.

export const REVEAL_LINE = "reveal-line";
export const REVEAL_LIVE = "reveal-live";

const DURATION_MS = 1500;
const SAMPLES = 160;

const ease = (t: number) =>
  t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

type Pt = { x: number; y: number };

function samplePath(path: SVGPathElement | null, n: number): Pt[] {
  const total = path?.getTotalLength() ?? 0;
  if (!path || total <= 0) return [];
  return Array.from({ length: n + 1 }, (_, i) => {
    const p = path.getPointAtLength((total * i) / n);
    return { x: p.x, y: p.y };
  });
}

export function useChartReveal(playKey: string) {
  const clipId = `reveal-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const boxRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  const [drawing, setDrawing] = useState(true);
  const stop = useRef<() => void>(() => undefined);

  // Before paint, so a new range never shows whole for a frame first.
  useLayoutEffect(() => {
    setDrawing(true);
  }, [playKey]);

  useEffect(() => {
    const box = boxRef.current;
    if (
      !box ||
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setDrawing(false);
      return;
    }
    let frame = 0;
    let guard = 0;
    let over = false;
    const finish = () => {
      if (over) return;
      over = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(guard);
      observer.disconnect();
      if (dotRef.current) dotRef.current.style.opacity = "0";
      setDrawing(false);
    };
    stop.current = finish;

    const play = () => {
      guard = window.setTimeout(finish, DURATION_MS + 1100);
      box.querySelector("[data-reveal]")?.setAttribute("width", "0");
      let pts: Pt[] = [];
      let start = 0;
      const tick = (now: number) => {
        if (over) return;
        const rect = box.querySelector("[data-reveal]");
        if (pts.length < 2) {
          // recharts draws only after it has measured its container.
          const curve = (cls: string) =>
            box.querySelector<SVGPathElement>(
              `.${cls} .recharts-line-curve, .${cls} .recharts-area-curve`,
            );
          pts = samplePath(curve(REVEAL_LINE), SAMPLES);
          if (rect && pts.length > 1) {
            pts = pts.concat(samplePath(curve(REVEAL_LIVE), 1));
            start = now;
          }
          frame = requestAnimationFrame(tick);
          return;
        }
        const t = Math.min(1, (now - start) / DURATION_MS);
        const x0 = pts[0].x;
        const x = x0 + (pts[pts.length - 1].x - x0) * ease(t);
        // The rect starts 20px left of the plot (see the caller's markup).
        rect?.setAttribute("width", String(x + 20));
        let i = 1;
        while (i < pts.length - 1 && pts[i].x < x) i += 1;
        const a = pts[i - 1];
        const b = pts[i];
        const f = b.x > a.x ? Math.min(1, (x - a.x) / (b.x - a.x)) : 1;
        if (dotRef.current) {
          dotRef.current.style.opacity = "1";
          dotRef.current.style.transform = `translate(${x}px, ${a.y + (b.y - a.y) * f}px)`;
        }
        if (t >= 1) finish();
        else frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        play();
      },
      { threshold: 0.35 },
    );
    observer.observe(box);
    return () => {
      over = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(guard);
      observer.disconnect();
    };
  }, [playKey]);

  return {
    clipId,
    boxRef,
    dotRef,
    className: drawing ? "chart-drawing" : "",
    style: { "--reveal-clip": `url(#${clipId})` } as CSSProperties,
    /** Touching the plot shows it whole at once. */
    skip: useCallback(() => stop.current(), []),
  };
}
