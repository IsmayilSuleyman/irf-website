"use client";

import { memo, useEffect, useRef, useState } from "react";
import type { SeasonTone } from "@/components/season/Season";
import "@/components/season/season.css";

// The string of lights under a header: a wire in shallow swags with small
// warm bulbs, one in five in the house's own colour. Drawn for the header's
// real width, so the swags keep their size from a phone to a wide screen.
// The glow sits in four layers that dim one after another; only their
// opacity moves, which the compositor does without repainting anything.

const HEIGHT = 40;
const LAYERS = 4;

type Bulb = { x: number; y: number; tilt: number; own: boolean; layer: number };

function hang(width: number): { wire: string; bulbs: Bulb[] } {
  const phone = width < 640;
  const swags = Math.max(2, Math.round(width / (phone ? 130 : 190)));
  const span = width / swags;
  const perSwag = Math.max(4, Math.round(span / 25));
  let wire = "M0 0";
  const bulbs: Bulb[] = [];
  for (let i = 0; i < swags; i++) {
    // No two swags hang quite alike.
    const sag = (phone ? 9 : 12.5) + 2.6 * Math.sin(i * 2.4 + 0.8);
    const from = i * span;
    wire += `Q${from + span / 2} ${2 * sag} ${from + span} 0`;
    for (let b = 0; b < perSwag; b++) {
      const t = (b + 0.5) / perSwag;
      const n = bulbs.length;
      bulbs.push({
        x: from + span * t,
        y: 4 * sag * t * (1 - t),
        tilt: Math.sin(n * 1.9) * 9,
        own: n % 5 === 2,
        layer: (n * 3 + i) % LAYERS,
      });
    }
  }
  return { wire, bulbs };
}

function Garland({ tone }: { tone: SeasonTone }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(Math.round(el.clientWidth));
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    return () => sizes.disconnect();
  }, []);

  const { wire, bulbs } = hang(width || 1);
  const frame = { width, height: HEIGHT, viewBox: `0 0 ${width} ${HEIGHT}` };

  return (
    <div ref={box} aria-hidden className="season-lights" data-tone={tone}>
      {width > 0 ? (
        <>
          <svg {...frame}>
            <path className="season-wire" d={wire} />
            {bulbs.map((b, i) => (
              <g
                key={i}
                transform={`translate(${b.x.toFixed(1)} ${b.y.toFixed(1)}) rotate(${b.tilt.toFixed(1)})`}
              >
                <rect className="season-cap" x="-1.3" y="-.4" width="2.6" height="2.8" rx=".7" />
                <ellipse
                  className="season-bulb"
                  data-own={b.own || undefined}
                  cy="5"
                  rx="2.3"
                  ry="3.1"
                />
              </g>
            ))}
          </svg>
          {Array.from({ length: LAYERS }, (_, layer) => (
            <svg
              key={layer}
              {...frame}
              className="season-glow"
              style={{ animationDelay: `${-1.9 * layer}s` }}
            >
              {bulbs.map((b, i) =>
                b.layer === layer ? (
                  <g key={i} transform={`translate(${b.x.toFixed(1)} ${(b.y + 5).toFixed(1)})`}>
                    <circle r="12" fill={`url(#season-${b.own ? tone : "warm"})`} />
                    <ellipse className="season-core" rx="1.5" ry="2.1" />
                  </g>
                ) : null,
              )}
            </svg>
          ))}
          <svg width="0" height="0">
            <defs>
              {(["warm", tone] as const).map((id) => (
                <radialGradient key={id} id={`season-${id}`} className={`season-light-${id}`}>
                  <stop offset="0" stopOpacity=".95" />
                  <stop offset=".26" stopOpacity=".5" />
                  <stop offset=".6" stopOpacity=".13" />
                  <stop offset="1" stopOpacity="0" />
                </radialGradient>
              ))}
            </defs>
          </svg>
        </>
      ) : null}
    </div>
  );
}

export default memo(Garland);
