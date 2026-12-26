"use client";

import { memo, useEffect, useRef, type CSSProperties } from "react";
import { GLEAM, SKIN, startTowers, TOWER_GLASS, type Towers } from "@/components/season/flameTowers";

// Baku at night from across the bay, for the midnight scene: the hill with
// the TV tower and the Flame Towers, the Old City with the Maiden Tower, the
// boulevard's lamps, and in front a snowy shore with a New Year tree.
//
// Everything is drawn on one 1600 × 900 board that covers the screen and is
// held at its bottom middle, so a phone sees the middle 415 units: the
// towers, the Maiden Tower and the tree stand there, the rest is for wide
// screens. The city is a still picture; whatever moves is a small piece of
// its own on top, so nothing large is ever repainted. The Flame Towers' light
// is a canvas between the hill and the town (flameTowers.ts).

const BOARD = { width: 1600, height: 900 };
const WATER = 742;

/** Where the water begins on a screen of this size, in pixels. */
export const waterline = (width: number, height: number) =>
  height -
  (BOARD.height - WATER) *
    Math.max(width / BOARD.width, height / BOARD.height);

/** A repeatable random source: the same windows are lit every time. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** The top of the hill at x, by straight lines between a few points. */
const HILL: [number, number][] = [
  [0, 722], [320, 700], [480, 676], [600, 656], [700, 648], [900, 648], [1040, 670], [1330, 708], [1600, 720],
];
function hillAt(x: number) {
  const i = Math.max(1, HILL.findIndex(([hx]) => hx >= x));
  const [x0, y0] = HILL[i - 1];
  const [x1, y1] = HILL[i];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

/** A row of houses as one outline, and its lit windows as two more. */
function houses(
  seed: number,
  ground: (x: number) => number,
  tall: (x: number) => [number, number],
  lit: number,
) {
  const rnd = seeded(seed);
  let walls = "";
  let dim = "";
  let bright = "";
  for (let x = -12; x < 1612; ) {
    const w = 15 + rnd() * 25;
    const [low, high] = tall(x + w / 2);
    const h = low + rnd() * (high - low);
    if (h > 4) {
      const floor = ground(x + w / 2);
      const top = floor - h;
      walls += `M${x.toFixed(1)} ${(floor + 40).toFixed(1)}V${top.toFixed(1)}h${w.toFixed(1)}V${(floor + 40).toFixed(1)}z`;
      if (rnd() < 0.25) walls += `M${(x + w * 0.4).toFixed(1)} ${top.toFixed(1)}v-6h1.4v6z`;
      for (let wy = top + 4.5; wy < floor - 3; wy += 6.2) {
        for (let wx = x + 3; wx < x + w - 3.5; wx += 5) {
          if (rnd() > lit) continue;
          const pane = `M${wx.toFixed(1)} ${wy.toFixed(1)}h1.9v2.7h-1.9z`;
          if (rnd() < 0.4) bright += pane;
          else dim += pane;
        }
      }
    }
    x += w + (rnd() < 0.3 ? 3 + rnd() * 6 : 0);
  }
  return { walls, dim, bright };
}

const FAR = houses(7, hillAt, (x) => (x > 690 && x < 910 ? [3, 9] : [6, 34]), 0.2);
const NEAR = houses(
  23,
  () => WATER,
  (x) => {
    if (x > 872 && x < 985) return [10, 24]; // the Old City stays low
    if (x > 560 && x <= 872) return [18, 44];
    if ((x > 180 && x < 335) || (x > 450 && x < 550)) return [0, 0];
    if ((x > 1065 && x < 1175) || (x > 1215 && x < 1355)) return [0, 0];
    return [24, 66];
  },
  0.34,
);

/** The houses on the slope, which hide the Flame Towers' feet, and the row
 *  before them, which comes down to both sides with the hill. */
const SLOPE = houses(
  58,
  (x) => (x > 900 ? 690 : 684),
  (x) => (x > 652 && x < 968 ? [34, 47] : [0, 0]),
  0.36,
);
const LOWER = houses(
  83,
  () => 718,
  (x) => {
    const k = Math.min(1, (x - 520) / 110, (1120 - x) / 130);
    return k > 0 ? [38 * k, 60 * k] : [0, 0];
  },
  0.4,
);
/** One of the apartment houses among them, lit from below. */
const residence = (x: number, y: number) => (
  <g transform={`translate(${x} ${y})`}>
    <path d="M0 76V13h2.5V9H6V4h4V1.5h8V4h4v5h3.5v4H28v63z" fill="url(#nc-stone)" />
    <path d="M4.6 15.5V74M10.8 15.5V74M17.2 15.5V74M23.4 15.5V74" stroke="#3d2812" strokeWidth="2.7" strokeDasharray="2.8 2.4" opacity=".78" />
    <path d="M10.8 6v6M17.2 6v6" stroke="#3d2812" strokeWidth="2.2" strokeDasharray="2 1.6" opacity=".7" />
    <path d="M0 13.4h28M2.5 9.4h23M6 4.4h16" stroke="#fff0cd" strokeWidth=".9" />
  </g>
);

/** The hill with the TV tower and the Flame Towers, unlit. */
const Hill = memo(function Hill() {
  return (
    <svg className="night-city" viewBox={`0 380 ${BOARD.width} ${WATER - 380}`}>
      <defs>
        <linearGradient id="nc-hill" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#1b3054" />
          <stop offset="1" stopColor="#0d1b33" />
        </linearGradient>
        <linearGradient id="nc-glass" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#3d5c8f" />
          <stop offset="1" stopColor="#182b4d" />
        </linearGradient>
        <linearGradient id="nc-dark" x1="0" y1="0" x2=".25" y2="1">
          <stop stopColor="#2c456f" />
          <stop offset=".22" stopColor="#152645" />
          <stop offset="1" stopColor="#0a1427" />
        </linearGradient>
        <linearGradient id="nc-mast" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#35548c" />
          <stop offset=".7" stopColor="#3f68ad" />
          <stop offset="1" stopColor="#5b93e6" />
        </linearGradient>
        <radialGradient id="nc-tip">
          <stop stopColor="#dcecff" stopOpacity=".9" />
          <stop offset=".3" stopColor="#a9cdff" stopOpacity=".32" />
          <stop offset="1" stopColor="#a9cdff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="nc-stone" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#6d5236" />
          <stop offset=".5" stopColor="#b8854a" />
          <stop offset="1" stopColor="#ffd591" />
        </linearGradient>
        <linearGradient id="nc-round" x1="0" y1="0" x2="1" y2="0">
          <stop stopColor="#1a1208" stopOpacity=".55" />
          <stop offset=".35" stopColor="#1a1208" stopOpacity="0" />
          <stop offset=".7" stopColor="#1a1208" stopOpacity=".1" />
          <stop offset="1" stopColor="#1a1208" stopOpacity=".6" />
        </linearGradient>
        <linearGradient id="nc-hall" x1="0" y1="0" x2="1" y2="0">
          <stop stopColor="#4a7dff" />
          <stop offset=".5" stopColor="#b77bff" />
          <stop offset="1" stopColor="#5ad1ff" />
        </linearGradient>
      </defs>

      {/* The hill and the houses on it */}
      <path d={FAR.walls} fill="#1a2d50" />
      <path d={`M0 742V${HILL.map(([x, y]) => `${x === 0 ? "" : `L${x} `}${y}`).join("")}V742Z`} fill="url(#nc-hill)" />
      <path d={FAR.dim + FAR.bright} fill="#ffcf8a" opacity=".5" />

      {/* TV tower */}
      <g>
        <path d="M613 692L623.4 614L625.6 536H630.4L632.6 614L643 692Z" fill="url(#nc-mast)" />
        <path d="M626.4 536V440h3.2v96z" fill="#35548c" />
        <path d="M627.4 440V398h1.2v42z" fill="#48659b" />
        <ellipse cx="628" cy="526" rx="10.5" ry="5.6" fill="#3a5688" />
        <ellipse cx="628" cy="517.5" rx="7" ry="3.2" fill="#48659b" />
        <ellipse cx="628" cy="472" rx="3.6" ry="2.2" fill="#48659b" />
        <path d="M618.5 527h19" stroke="#bfe6ff" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="1.4 2.2" />
        <path d="M628 640V542M628 510V444" stroke="#7fd0ff" strokeWidth="1.3" opacity=".8" />
        <circle cx="628" cy="398" r="1.7" fill="#ff5f57" />
      </g>

      {/* The Flame Towers */}
      {TOWER_GLASS.map((t) => (
        <g key={t.body}>
          <path d={t.body} fill="url(#nc-dark)" stroke="#6d8fc4" strokeWidth=".8" strokeOpacity=".5" />
          {t.side ? <path d={t.side} fill="#060d1c" fillOpacity=".55" /> : null}
          <circle cx={t.tip[0]} cy={t.tip[1]} r="7" fill="url(#nc-tip)" />
          <circle cx={t.tip[0]} cy={t.tip[1]} r="1.1" fill="#fff" />
        </g>
      ))}
    </svg>
  );
});

/** The houses before the towers. */
const Slope = memo(function Slope() {
  return (
    <svg className="night-city" viewBox={`0 380 ${BOARD.width} ${WATER - 380}`}>
      <path d={`${SLOPE.walls}M657 742V652h306v90z`} fill="#12213e" />
      <path d={SLOPE.dim + SLOPE.bright} fill="#ffcf8a" opacity=".6" />
      {residence(767, 611)}
      {residence(845, 618)}
      <path d={LOWER.walls} fill="#0f1c36" />
      <path d={LOWER.dim} fill="#ffc577" opacity=".42" />
      <path d={LOWER.bright} fill="#ffdca2" opacity=".78" />
    </svg>
  );
});

/** Everything along the water, which also lies in it upside down. */
const Town = memo(function Town() {
  return (
    <svg className="night-city" viewBox={`0 380 ${BOARD.width} ${WATER - 380}`}>
      {/* Along the water: from the left, the Crystal Hall, the flag, the
          Government House, the Old City, the wheel, the Crescent, the SOCAR
          tower */}
      <path d="M186 742L196 707L212 722L224 697L243 718L257 692L272 718L291 697L303 722L319 707L329 742Z" fill="url(#nc-hall)" opacity=".8" />
      <path d="M186 742L212 722L224 697M212 722L243 718L257 692M243 718L272 718L291 697M272 718L303 722L319 707M303 722L329 742" stroke="#0b1730" strokeWidth="1.4" fill="none" opacity=".55" />
      <g>
        <path d="M394 742V566h2.2v176z" fill="#6f88b5" />
        <path d="M396.4 568c14-6 26 5 45 0v7.6c-19 5-31-6-45 0z" fill="#1aa6e2" />
        <path d="M396.4 575.6c14-6 26 5 45 0v7.6c-19 5-31-6-45 0z" fill="#ef3340" />
        <path d="M396.4 583.2c14-6 26 5 45 0v7.6c-19 5-31-6-45 0z" fill="#4faf3f" />
      </g>
      <path d="M456 742V702h-3v-5h4v-20h17v20h13v-28h26v28h13v-20h17v20h4v5h-3v40z" fill="url(#nc-stone)" opacity=".9" />
      <path d="M460 733h84" stroke="#4a3016" strokeWidth="14" strokeDasharray="4.6 5.3" opacity=".8" />
      <path d="M460 713h84M460 687h11M490 681h20M529 687h11" stroke="#4a3016" strokeWidth="7" strokeDasharray="3 3.6" opacity=".7" />
      <path d={NEAR.walls} fill="#0c1830" />
      <path d={NEAR.dim} fill="#ffc577" opacity=".5" />
      <path d={NEAR.bright} fill="#ffe2ae" opacity=".92" />

      {/* A minaret and the Maiden Tower, lit from below */}
      <path d="M886.6 742V694h-1.6v-3h1.6v-9l2.4-7 2.4 7v9h1.6v3h-1.6v48z" fill="#a87b45" />
      <path d="M949 742V672c0-3 16-3 18 1l2.5 69z" fill="url(#nc-stone)" />
      <path d="M949 742V672c0-3 16-3 18 1l2.5 69z" fill="#1a1208" opacity=".32" />
      <path d="M908 742l2.4-76c0-4 36-4 37 0l2.6 76z" fill="url(#nc-stone)" />
      <path d="M908 742l2.4-76c0-4 36-4 37 0l2.6 76z" fill="url(#nc-round)" />
      <path d="M909.8 684h38M909.6 691h38.4M909.4 698h38.8M909.2 705h39.2M909 712h39.6M908.7 719h40M908.4 726h40.6M908.2 733h41" stroke="#4d3517" strokeWidth="1.1" opacity=".42" />
      <path d="M927 677v5.5M933 694v5M923 709v5" stroke="#2a1c0b" strokeWidth="1.9" strokeLinecap="round" />

      {/* The wheel on the boulevard */}
      <g fill="none" stroke="#7f9bd0" strokeWidth="1">
        <path d="M1120 690l-19 52M1120 690l19 52" strokeWidth="2.2" />
        {Array.from({ length: 8 }, (_, i) => (
          <path key={i} d="M1120 645V735" opacity=".4" transform={`rotate(${i * 22.5} 1120 690)`} />
        ))}
        <circle cx="1120" cy="690" r="45" strokeWidth="1.6" />
        <circle cx="1120" cy="690" r="45" stroke="#c9b6ff" strokeWidth="3.4" strokeLinecap="round" strokeDasharray=".1 11.68" />
      </g>
      <path d="M1223 742a62 62 0 01124 0h-7a55 48 0 00-110 0z" fill="#44649c" />
      <path d="M1225 738a60 60 0 01120 0" fill="none" stroke="#a9d2ff" strokeWidth="1.4" strokeDasharray="1.6 3.4" />
      <path d="M1402 742C1400 690 1405 618 1426 562C1442 602 1454 664 1452 742Z" fill="url(#nc-glass)" />
      <path d="M1403 716C1420 700 1438 690 1451 690M1403 690C1419 674 1436 662 1448 662M1405 662C1418 648 1432 636 1444 634M1409 634C1418 622 1428 612 1438 608" stroke="#9fd0ff" strokeWidth="1.3" fill="none" opacity=".65" />

      {/* The boulevard's lamps */}
      <path d="M2 738.5H1600" stroke="#ffcf87" strokeWidth="7" strokeLinecap="round" strokeDasharray=".1 21.6" opacity=".22" />
      <path d="M2 738.5H1600" stroke="#fff0cf" strokeWidth="2.5" strokeLinecap="round" strokeDasharray=".1 21.6" />
    </svg>
  );
});

/** The lamps in the water: long golden trails of short strokes, wider and
 *  fainter towards us, each laid into a light line of the water (7 units
 *  apart, see .night-ground::after). */
const GLINTS = (() => {
  const rnd = seeded(404);
  const rows = Array.from({ length: 12 }, () => "");
  for (let x = 2; x < 1600; x += 21.6) {
    const reach = 3 + Math.floor(9 * rnd() ** 1.5);
    for (let i = 0; i < reach; i++) {
      const w = (1.8 + i * 0.5) * (0.4 + rnd() * 1.2);
      const at = x + (rnd() - 0.5) * (1 + i * 0.42) - w / 2;
      rows[i] += `M${at.toFixed(1)} ${(743.7 + 7 * i).toFixed(1)}h${w.toFixed(1)}`;
    }
  }
  return rows;
})();
const Glints = memo(function Glints() {
  return (
    <svg className="night-glints" viewBox="0 742 1600 104">
      {GLINTS.map((d, i) => (
        <path key={i} d={d} stroke={i < 4 ? "#ffd48c" : "#ffb556"} strokeWidth="2.1" strokeLinecap="round" opacity={0.9 - i * 0.066} />
      ))}
    </svg>
  );
});

/** A spruce, 100 wide and 160 high, standing on 0,0: boughs laid over each
 *  other from the lowest up, every one with its shadow and its own snow. */
function boughs(seed: number) {
  const rnd = seeded(seed);
  const f = (n: number) => n.toFixed(1);
  const rows: { shade: string; body: string; snow: string }[] = [];
  const count = 14;
  for (let i = count; i >= 1; i--) {
    const t = i / count;
    const h = 8 + 9 * t;
    const row = { shade: "", body: "", snow: "" };
    for (const side of [1, -1]) {
      const w = (4 + 47 * Math.pow(t, 0.92)) * (0.84 + rnd() * 0.2);
      const y = -160 + 152 * Math.pow(t, 0.94) + rnd() * 3;
      const x = (k: number) => f(side * w * k);
      const shape = (dy: number) =>
        `M0 ${f(y - h * 0.95 + dy)}Q${x(0.45)} ${f(y - h * 0.6 + dy)} ${x(1)} ${f(y + h * 0.36 + dy)}` +
        `Q${x(0.74)} ${f(y + h * 0.42 + dy)} ${x(0.62)} ${f(y + h * 0.62 + dy)}Q${x(0.44)} ${f(y + h * 0.5 + dy)} ${x(0.32)} ${f(y + h * 0.78 + dy)}` +
        `Q${x(0.16)} ${f(y + h * 0.6 + dy)} 0 ${f(y + h * 0.9 + dy)}Z`;
      row.shade += shape(3.2);
      row.body += shape(0);
      const from = 0.16 + rnd() * 0.22;
      const thick = h * (0.2 + rnd() * 0.12);
      row.snow +=
        `M${x(from)} ${f(y - h * (0.86 - from * 0.5))}Q${x(0.62)} ${f(y - h * 0.44)} ${x(1)} ${f(y + h * 0.36)}` +
        `Q${x(0.7)} ${f(y - h * 0.44 + thick * 1.5)} ${x(from)} ${f(y - h * (0.86 - from * 0.5) + thick)}Z`;
    }
    rows.push(row);
  }
  return rows;
}
const SPRUCE = boughs(11);

function Spruce({ needles, shade, snow }: { needles: string; shade: string; snow: string }) {
  return (
    <>
      <path d="M-3.4 -8h6.8V7h-6.8z" fill="#1d1510" />
      {SPRUCE.map((row, i) => (
        <g key={i}>
          <path d={row.shade} fill={shade} />
          <path d={row.body} fill={needles} />
          <path d={row.snow} fill={snow} />
        </g>
      ))}
    </>
  );
}

/** The New Year tree's strings of lights: one swag per line, lit bulbs along
 *  it, handed out to three layers that dim in turn. */
const SWAGS = [[-131, 9], [-109, 17], [-86, 25], [-62, 33], [-37, 40], [-13, 45]].map(([y, half], i) => {
  const count = 3 + i;
  const tilt = i % 2 ? 3.5 : -3.5;
  const at = (x: number) => y + tilt * (x / half) + 5.5 * (1 - (x / half) ** 2);
  return {
    d: `M${-half} ${at(-half)}Q0 ${y + 11} ${half} ${at(half)}`,
    bulbs: Array.from({ length: count }, (_, j) => {
      const x = -half + (2 * half * (j + 0.5)) / count;
      return [x, at(x)] as const;
    }),
  };
});
const BULBS = SWAGS.flatMap((s) => s.bulbs);
const BULB_COLOURS = ["#ffcf74", "#ffcf74", "#ff7468", "#ffcf74", "#ffcf74", "#7db6ff"];
const BALLS: [number, number, string][] = [
  [4, -120, "#c22f3a"], [-9, -99, "#dba53e"], [13, -95, "#c22f3a"], [-3, -75, "#dba53e"], [21, -71, "#dba53e"], [-22, -73, "#c22f3a"],
  [8, -49, "#c22f3a"], [-14, -47, "#dba53e"], [30, -45, "#c22f3a"], [-34, -46, "#dba53e"], [-3, -23, "#c22f3a"], [20, -22, "#dba53e"], [-25, -21, "#c22f3a"],
];
/** The house mark as the tree's star: one arm, turned four times. */
const STAR_ARM = "M1.2 -14V-2.3L3.6 -4.8V-11.6ZM-1.2 -14V-2.3L-3.6 -4.8V-11.6Z";

const NewYearTree = memo(function NewYearTree() {
  const frame = { viewBox: "-70 -190 140 205" };
  return (
    <div className="night-tree">
      <svg {...frame}>
        <defs>
          <radialGradient id="ny-warm">
            <stop stopColor="#ffc873" stopOpacity=".6" />
            <stop offset="1" stopColor="#ffc873" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="0" cy="-72" r="70" fill="url(#ny-warm)" opacity=".42" />
        <ellipse cx="0" cy="5" rx="68" ry="9" fill="url(#ny-warm)" />
        <Spruce needles="#1c5145" shade="#0a2628" snow="#e6f0f9" />
        <g fill="none" stroke="#ffd58a" strokeWidth=".7" opacity=".5">
          {SWAGS.map((s) => (
            <path key={s.d} d={s.d} />
          ))}
        </g>
        {BALLS.map(([x, y, colour]) => (
          <g key={`${x},${y}`}>
            <circle cx={x} cy={y} r="2.7" fill={colour} />
            <circle cx={x - 0.9} cy={y - 1} r=".8" fill="#fff" opacity=".8" />
          </g>
        ))}
        <circle cx="0" cy="-168" r="22" fill="url(#ny-warm)" />
        <g transform="translate(0 -168)" fill="#ffe3a0">
          {[0, 90, 180, 270].map((a) => (
            <path key={a} d={STAR_ARM} transform={`rotate(${a})`} />
          ))}
        </g>
      </svg>
      {[0, 1, 2].map((layer) => (
        <svg key={layer} {...frame} className="night-bulbs" style={{ animationDelay: `${-1.1 * layer}s` }}>
          {BULBS.map(([x, y], i) => {
            if (i % 3 !== layer) return null;
            const colour = BULB_COLOURS[i % BULB_COLOURS.length];
            return (
              <g key={i}>
                <circle cx={x} cy={y} r="6.4" fill={colour} opacity=".14" />
                <circle cx={x} cy={y} r="3.3" fill={colour} opacity=".42" />
                <circle cx={x} cy={y} r="1.5" fill="#fff8e6" />
              </g>
            );
          })}
        </svg>
      ))}
    </div>
  );
});

const Shore = memo(function Shore() {
  const tree = (x: number, y: number, size: number) => (
    <use href="#ns-spruce" transform={`translate(${x} ${y}) scale(${size})`} />
  );
  return (
    <svg className="night-shore" viewBox="0 690 1600 210">
      <defs>
        <g id="ns-spruce">
          <Spruce needles="#12303c" shade="#081a28" snow="#8ea9c8" />
        </g>
        <linearGradient id="ns-snow" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#c3d6ea" />
          <stop offset=".5" stopColor="#87a4c6" />
          <stop offset="1" stopColor="#48658d" />
        </linearGradient>
        <linearGradient id="ns-back" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#7793b7" />
          <stop offset="1" stopColor="#3b577f" />
        </linearGradient>
      </defs>
      {tree(1236, 838, 0.56)}
      {tree(1292, 843, 0.78)}
      {tree(372, 840, 0.62)}
      <path d="M0 852C150 826 330 838 480 846C660 856 760 836 930 842C1120 850 1260 822 1410 834C1500 840 1560 850 1600 846V900H0Z" fill="url(#ns-back)" />
      {tree(1404, 862, 1.08)}
      {tree(1516, 872, 0.82)}
      {tree(214, 866, 1.02)}
      {tree(104, 874, 0.74)}
      <path d="M0 876C140 852 300 872 470 866C600 861 690 846 820 858C960 871 1090 872 1230 860C1380 848 1500 874 1600 866V900H0Z" fill="url(#ns-snow)" />
    </svg>
  );
});

/** Behind the fireworks: the stars. In front of them: everything else. */
export const NightSky = memo(function NightSky() {
  const rnd = seeded(91);
  const stars = [0, 1, 2].map(() =>
    Array.from({ length: 46 }, () => `M${(rnd() * 1600).toFixed(0)} ${(Math.pow(rnd(), 1.4) * 560).toFixed(0)}h.01`).join(""),
  );
  return (
    <svg className="night-stars" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice">
      {stars.map((d, i) => (
        <path key={i} d={d} stroke="#dcebff" strokeLinecap="round" strokeWidth={[1.3, 1.9, 2.7][i]} opacity={[0.4, 0.55, 0.8][i]} />
      ))}
    </svg>
  );
});

/** Lays a piece of the board over the ground, whose origin is 800, 742. */
const lay = (part: typeof SKIN): CSSProperties => ({
  left: `calc(${part.x - 800} * var(--u))`,
  top: `calc(${part.y - WATER} * var(--u))`,
  width: `calc(${part.width} * var(--u))`,
  height: `calc(${part.height} * var(--u))`,
});

export function NightCity({ struck, still }: { struck: boolean; still: boolean }) {
  const skin = useRef<HTMLCanvasElement>(null);
  const water = useRef<HTMLCanvasElement>(null);
  const towers = useRef<Towers | null>(null);

  useEffect(() => {
    if (!skin.current || !water.current) return;
    const lit = startTowers(skin.current, water.current, still);
    towers.current = lit;
    return () => {
      lit.stop();
      towers.current = null;
    };
  }, [still]);
  useEffect(() => {
    if (struck) towers.current?.flag();
  }, [struck, still]);

  return (
    <div className="night-ground">
      <Hill />
      <canvas ref={skin} aria-hidden style={lay(SKIN)} />
      <Slope />
      <Town />
      <div className="night-mirror">
        <Town />
      </div>
      <Glints />
      <canvas ref={water} aria-hidden style={lay(GLEAM)} />
      <Shore />
      <NewYearTree />
    </div>
  );
}
