// The Flame Towers and their skin of light, for the night over Baku.
//
// Seen from the sea, as they are: three curved blades with the tip on one
// edge, the first turned away from the other two, of which the smaller stands
// half behind. On the real ones every floor carries one line of lamps behind
// the glass, and a film runs over all of them together: fire on most nights,
// the flag on holidays. It is the same here. A tower is an outline with a
// line of lamps per floor, and fire() and flag() say how a lamp at that place
// shines now. Everything is in units of the 1600 × 900 board.

type Point = readonly [x: number, y: number];
type Line = readonly Point[];

/** A smooth line through the points (Catmull-Rom), in short straight steps. */
function curve(points: Line): Line {
  const out: Point[] = [points[0]];
  const last = points.length - 1;
  for (let i = 0; i < last; i++) {
    const [a, b, c, d] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(last, i + 2)]];
    for (let step = 1; step <= 6; step++) {
      const t = step / 6;
      const on = (k: 0 | 1) =>
        0.5 *
        (2 * b[k] +
          (c[k] - a[k]) * t +
          (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
          (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
      out.push([on(0), on(1)]);
    }
  }
  return out;
}

/** Where a line that runs downwards is at height y. */
function across(line: Line, y: number) {
  let i = 1;
  while (i < line.length - 1 && line[i][1] < y) i++;
  const [x0, y0] = line[i - 1];
  const [x1, y1] = line[i];
  const t = y1 === y0 ? 0 : (y - y0) / (y1 - y0);
  return x0 + (x1 - x0) * Math.min(1, Math.max(0, t));
}

type Tower = {
  tip: Point;
  left: Line;
  /** The edge between the wide face and the narrow one, if both are seen. */
  seam?: Line;
  right: Line;
  /** The first and the last lit floor. */
  lit: readonly [number, number];
  /** Its share of the light, and where the film's middle is on it. */
  dim: number;
  middle: number;
  /** The crescent's size. */
  moon: number;
};

const FAR_LEFT: Tower = {
  tip: [684.3, 435],
  left: curve([[684.3, 435], [683.5, 445.1], [682.4, 458.3], [680.4, 471.5], [678.9, 481.6], [675.8, 501], [673.4, 516.5], [670.7, 539.8], [668.8, 566.9], [668, 590.2], [669.2, 617.4], [671.1, 636.8], [672.7, 650]]),
  seam: curve([[684.3, 435], [695.2, 443.5], [706, 453.6], [713.8, 464.5], [719.2, 476.1], [723.1, 493.2], [726.2, 514.9], [729.3, 539.8], [733.2, 566.9], [737.1, 590.2], [742.5, 617.4], [747.9, 639.1], [751, 650]]),
  right: curve([[684.3, 435], [693.6, 439.3], [703.7, 445.9], [713.8, 454.8], [721.5, 465.3], [727, 477.7], [730.9, 494.8], [734.7, 516.5], [738.6, 539.8], [743.3, 566.9], [747.2, 590.2], [752.6, 617.4], [757.2, 639.1], [759.6, 650]]),
  lit: [443, 650],
  dim: 1,
  middle: 702,
  moon: 23,
};
const RIGHT: Tower = {
  tip: [937.3, 454.4],
  left: curve([[937.3, 454.4], [930.3, 456.7], [922.5, 461], [914.8, 467.2], [907, 475.7], [899.2, 487], [891.5, 502.5], [884.5, 520.4], [877.9, 543.6], [872.5, 570.8], [868.2, 598], [865.5, 625.1], [865.1, 648.4], [866.7, 671.7]]),
  right: curve([[937.3, 454.4], [938.8, 466], [941.2, 481.6], [943.9, 499.4], [946.6, 520.4], [949.3, 543.6], [950.9, 570.8], [951.2, 594.1], [950.5, 621.2], [948.5, 648.4], [945.8, 671.7]]),
  lit: [488, 668],
  dim: 1,
  middle: 912,
  moon: 24,
};
const BEHIND: Tower = {
  tip: [862.8, 485.4],
  left: curve([[862.8, 485.4], [855.8, 487.4], [848.8, 490.9], [841.8, 496.3], [834.8, 504.1], [828.6, 514.2], [822.4, 532], [817, 553.7], [812.3, 578.6], [808.5, 605.7], [806.1, 644.5]]),
  seam: curve([[862.8, 485.4], [860.8, 494.8], [858.9, 507.2], [857.3, 524.2], [856.6, 547.5], [856.2, 578.6], [856.2, 609.6], [856.6, 644.5]]),
  right: curve([[862.8, 485.4], [864.3, 494.8], [866.3, 508.7], [868.6, 528.1], [870.9, 551.4], [872.5, 578.6], [873.3, 609.6], [872.9, 644.5]]),
  lit: [495, 644],
  dim: 0.88,
  middle: 838,
  moon: 16,
};

const TOWERS = [BEHIND, FAR_LEFT, RIGHT];

const shape = (left: Line, right: Line) =>
  `M${[...left, ...[...right].reverse()].map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`;

/** The unlit towers for the drawing, from the back to the front. */
export const TOWER_GLASS = TOWERS.map((t) => ({
  tip: t.tip,
  body: shape(t.left, t.right),
  side: t.seam ? shape(t.seam, t.right) : null,
}));

/** The part of the board the light needs: the towers and their glow, and
 *  the water in front of them. */
export const SKIN = { x: 636, y: 404, width: 348, height: 284 };
export const GLEAM = { x: 636, y: 742, width: 348, height: 106 };

/** Height of a floor, and length and thickness of a lamp. */
const FLOOR = 6.2;
const LAMP = 3.1;
const THICK = 2;

type Lamp = {
  x0: number; y0: number; x1: number; y1: number;
  /** Its place in the film: from the middle, and up from the foot (0–1). */
  u: number; v: number;
  shade: number;
  tower: number;
  /** Floors above (−) or below (+) the crescent's middle. */
  row: number;
  /** Its line in the water, if it is on the wide face. */
  floor: number;
};
type Floor = { x: number; width: number; depth: number; r: number; g: number; b: number; lamps: number };

function lamps() {
  const all: Lamp[] = [];
  const floors: Floor[] = [];
  TOWERS.forEach((t, tower) => {
    const [top, foot] = t.lit;
    const middle = Math.round((0.495 * (foot - top)) / FLOOR);
    for (let y = foot, up = 0; y >= top; y -= FLOOR, up++) {
      const v = (foot - y) / (foot - top);
      const row = (x0: number, y0: number, x1: number, y1: number, arch: number, shade: number, floor: number) => {
        const n = Math.round((x1 - x0) / LAMP);
        for (let i = 0; i < n; i++) {
          const [a, b] = [i / n, (i + 1) / n];
          const at = (k: number) => y0 + (y1 - y0) * k - arch * Math.sin(Math.PI * k);
          const x = x0 + (x1 - x0) * a;
          all.push({
            x0: x, y0: at(a), x1: x0 + (x1 - x0) * b, y1: at(b),
            u: x + LAMP / 2 - t.middle, v, tower, floor,
            row: middle - up,
            shade: shade * (0.86 + 0.14 * Math.sin(Math.PI * ((a + b) / 2))),
          });
        }
      };
      // The tower behind ends where the one in front of it begins.
      const cover = t === BEHIND ? across(RIGHT.left, y) - 1.6 : Infinity;
      const x0 = across(t.left, y) + (t.seam ? 1.5 : 2.6);
      const x1 = Math.min(cover, across(t.seam ?? t.right, y) - 1.4);
      if (x1 - x0 < 3) continue;
      floors.push({ x: (x0 + x1) / 2, width: x1 - x0, depth: v, r: 0, g: 0, b: 0, lamps: 0 });
      row(x0, y, x1, y, 1.8 * v, t.dim, floors.length - 1);
      if (!t.seam) continue;
      // The narrow face runs away from us, so its lines fall.
      const from = across(t.seam, y) + 1.4;
      const fall = (across(t.right, y) - from) * (0.16 + 0.5 * v);
      const to = Math.min(cover, across(t.right, y + fall) - 1.2);
      if (to - from > 2) row(from, y, to, y + fall, 0, t.dim * 0.62, -1);
    }
  });
  return { all, floors };
}

/* ---- What the lamps can show ---- */

type Rgb = readonly [number, number, number];

/** From an ember to white heat. */
const HEAT: [number, Rgb][] = [
  [0, [58, 8, 16]],
  [0.18, [128, 14, 18]],
  [0.38, [222, 38, 20]],
  [0.58, [255, 92, 26]],
  [0.76, [255, 158, 54]],
  [0.9, [255, 212, 122]],
  [1, [255, 243, 212]],
];
const HEATS = 40;
const BLUE: Rgb = [38, 156, 255];
const RED: Rgb = [255, 38, 66];
const GREEN: Rgb = [44, 214, 92];
const WHITE: Rgb = [255, 255, 255];
const FLAG = [BLUE, RED, GREEN, WHITE];
const LEVELS = 8;

const PALETTE: Rgb[] = [
  ...Array.from({ length: HEATS }, (_, i): Rgb => {
    const heat = i / (HEATS - 1);
    const k = Math.max(1, HEAT.findIndex(([at]) => at >= heat));
    const [from, a] = HEAT[k - 1];
    const [to, b] = HEAT[k];
    const t = (heat - from) / (to - from);
    return [0, 1, 2].map((c) => Math.round(a[c] + (b[c] - a[c]) * t)) as unknown as Rgb;
  }),
  ...FLAG.flatMap((colour) =>
    Array.from({ length: LEVELS }, (_, i): Rgb => {
      const light = 0.3 + (0.7 * i) / (LEVELS - 1);
      return colour.map((c) => Math.round(c * light)) as unknown as Rgb;
    }),
  ),
];
const INK = PALETTE.map((c) => `rgb(${c.join()})`);

const unit = (n: number) => Math.min(1, Math.max(0, n));

/** Soft noise, the same on every visit. */
const GRAIN = (() => {
  let s = 77;
  return Float32Array.from({ length: 4096 }, () => (s = (s * 16807) % 2147483647) / 2147483647);
})();
function noise(x: number, y: number) {
  const [xi, yi] = [Math.floor(x), Math.floor(y)];
  const [xf, yf] = [x - xi, y - yi];
  const [s, t] = [xf * xf * (3 - 2 * xf), yf * yf * (3 - 2 * yf)];
  const g = (a: number, b: number) => GRAIN[(a & 63) | ((b & 63) << 6)];
  const top = g(xi, yi) + (g(xi + 1, yi) - g(xi, yi)) * s;
  const low = g(xi, yi + 1) + (g(xi + 1, yi + 1) - g(xi, yi + 1)) * s;
  return top + (low - top) * t;
}

/** Fire: white at the foot, red above, tongues that climb and tear off. */
function fire(lamp: Lamp, t: number) {
  const own = lamp.tower * 17.3;
  const bend = noise(lamp.v * 3 + own, t * 0.7) - 0.5;
  const x = lamp.u / 26 + bend * lamp.v * 1.5;
  const tongues = noise(x * 1.7 + own, lamp.v * 2.6 - t * 1.05);
  const licks = noise(x * 4.1 + own, lamp.v * 6.4 - t * 2.1);
  const heat =
    1.04 - 0.98 * lamp.v +
    (tongues - 0.5) * (0.85 + 0.75 * lamp.v) +
    (licks - 0.5) * 0.5;
  return Math.round(unit(Math.min(0.95, heat) * lamp.shade) * (HEATS - 1));
}

/** The flag in a light wind: blue, red and green, and the crescent with its
 *  star, which keep to their floors so that they stay in shape. */
function flag(lamp: Lamp, t: number) {
  const { moon } = TOWERS[lamp.tower];
  const wave = Math.sin(lamp.u * 0.055 - t * 2.1 + lamp.tower * 1.4);
  const v = lamp.v + wave * 0.013;
  const light = unit(0.82 + 0.18 * Math.sin(lamp.u * 0.07 - t * 2.1 + lamp.v * 2.5 + lamp.tower)) * lamp.shade;
  let colour = v > 0.68 ? 0 : v > 0.31 ? 1 : 2;
  if (lamp.floor >= 0 && Math.abs(lamp.row) < 5) {
    const y = lamp.row * FLOOR;
    const crescent = Math.hypot(lamp.u, y) < moon && Math.hypot(lamp.u - 0.32 * moon, y) > 0.82 * moon;
    const star = Math.abs(lamp.u - 0.66 * moon) < 0.44 * moon - Math.abs(y) * 0.78;
    if (crescent || star) colour = 3;
  }
  return HEATS + colour * LEVELS + Math.round(light * (LEVELS - 1));
}

/** The flag climbs from the foot to the tip in this many seconds, behind an
 *  edge of white light. */
const RISE = 1.5;

export type Towers = {
  /** Midnight: the fire gives way to the flag. */
  flag: () => void;
  stop: () => void;
};

/**
 * Lights the towers on `skin`, and their gleam on `water`. The two canvases
 * lie on SKIN and GLEAM. With `still` there is one picture and no film.
 */
export function startTowers(skin: HTMLCanvasElement, water: HTMLCanvasElement, still: boolean): Towers {
  const ctx = skin.getContext("2d");
  const wet = water.getContext("2d");
  if (!ctx || !wet) return { flag: () => {}, stop: () => {} };

  const { all, floors } = lamps();
  const buckets = PALETTE.map((): Lamp[] => []);
  // Two small copies of the light, laid back over it large: its glow.
  const near = document.createElement("canvas");
  const wide = document.createElement("canvas");
  const [nearCtx, wideCtx] = [near.getContext("2d")!, wide.getContext("2d")!];

  const born = performance.now();
  let struck = Infinity;
  /** Dots per unit of the board; none while the scene is not laid out. */
  let scale = 0;
  let frame = 0;
  let painted = 0;

  const size = () => {
    // Never below two dots per pixel: thin lines at even distances flicker
    // from one to the next when they fall between the dots.
    const dots = Math.min(2.5, Math.max(2, window.devicePixelRatio || 1));
    scale = (skin.clientWidth / SKIN.width) * dots;
    if (!scale) return;
    skin.width = Math.round(SKIN.width * scale);
    skin.height = Math.round(SKIN.height * scale);
    near.width = Math.round(SKIN.width / 2);
    near.height = Math.round(SKIN.height / 2);
    wide.width = Math.round(SKIN.width / 12);
    wide.height = Math.round(SKIN.height / 12);
    water.width = GLEAM.width;
    water.height = GLEAM.height;
  };

  const paint = (now: number) => {
    if (!scale) return;
    const t = (now - born) / 1000 + 20;
    const since = (now - struck) / 1000;
    for (const bucket of buckets) bucket.length = 0;
    for (const floor of floors) floor.r = floor.g = floor.b = floor.lamps = 0;

    for (const lamp of all) {
      const passed = since / RISE - lamp.v;
      const ink =
        passed < 0 || since < 0 ? fire(lamp, t)
        : passed < 0.1 && !still ? PALETTE.length - 1
        : flag(lamp, t);
      buckets[ink].push(lamp);
      if (lamp.floor < 0) continue;
      const floor = floors[lamp.floor];
      const [r, g, b] = PALETTE[ink];
      floor.r += r;
      floor.g += g;
      floor.b += b;
      floor.lamps++;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, skin.width, skin.height);
    ctx.setTransform(scale, 0, 0, scale, -SKIN.x * scale, -SKIN.y * scale);
    buckets.forEach((bucket, ink) => {
      if (!bucket.length) return;
      ctx.fillStyle = INK[ink];
      ctx.beginPath();
      for (const l of bucket) {
        ctx.moveTo(l.x0, l.y0);
        ctx.lineTo(l.x1, l.y1);
        ctx.lineTo(l.x1, l.y1 + THICK);
        ctx.lineTo(l.x0, l.y0 + THICK);
      }
      ctx.fill();
    });

    nearCtx.clearRect(0, 0, near.width, near.height);
    nearCtx.drawImage(skin, 0, 0, near.width, near.height);
    wideCtx.clearRect(0, 0, wide.width, wide.height);
    wideCtx.drawImage(near, 0, 0, wide.width, wide.height);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.5;
    ctx.drawImage(near, 0, 0, skin.width, skin.height);
    ctx.globalAlpha = 0.6;
    ctx.drawImage(wide, 0, 0, skin.width, skin.height);

    // In the water every floor is a short stroke that never lies still.
    wet.clearRect(0, 0, water.width, water.height);
    for (const floor of floors) {
      if (!floor.lamps) continue;
      const y = 5 + floor.depth * 88;
      const time = still ? 0 : t;
      const sway = Math.sin(time * 1.5 + floor.depth * 31 + floor.x) * (1 + 3.2 * floor.depth);
      const width = floor.width * (1 + 0.14 * Math.sin(time * 1.1 + floor.depth * 57));
      const x = floor.x - GLEAM.x + sway;
      const ink = [floor.r, floor.g, floor.b].map((c) => Math.round(c / floor.lamps));
      // Soft at both ends: five strokes, each shorter than the last.
      wet.fillStyle = `rgba(${ink.join()},${(0.2 * (1 - 0.62 * floor.depth)).toFixed(3)})`;
      for (const part of [1.16, 0.98, 0.79, 0.58, 0.36]) {
        wet.fillRect(x - (width * part) / 2, y, width * part, 2.3);
      }
    }
  };

  const loop = (now: number) => {
    frame = requestAnimationFrame(loop);
    if (now - painted < 44) return; // a film needs no more pictures than that
    painted = now;
    paint(now);
  };

  if (!still) frame = requestAnimationFrame(loop);
  // Also tells the first size, once the dialog is open.
  const resized = new ResizeObserver(() => {
    size();
    paint(performance.now());
  });
  resized.observe(skin);

  return {
    flag: () => {
      if (struck !== Infinity) return;
      // Without a film there is no rise to wait for.
      struck = performance.now() - (still ? 1000 * RISE * 2 : 0);
      if (still) paint(performance.now());
    },
    stop: () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
    },
  };
}
