import type { Ledge } from "@/components/season/snowfall";

// The snow lying on the cards. Every glass card (and the phone dock) gets its
// own drift, drawn once as a small SVG for its exact width and corner radius
// and handed to the stylesheet as a custom property; season.css paints it on
// a pseudo-element. React's own nodes are never added to or moved, and a card
// that appears, folds open or changes width is simply measured again.

/** Cards that clip their children would cut the snow off, so they go bare. */
const CARDS = ".glass:not(.overflow-hidden), .glass-dock";

/** Room around the card's top edge inside the drawing, in pixels. */
const ABOVE = 16;
const SIDE = 6;

/** A repeatable random source, so a card keeps its drift when redrawn. */
function seeded(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth noise between 0 and 1 with bumps about `span` pixels wide. */
function noise(rnd: () => number, length: number, span: number) {
  const knots = Array.from({ length: Math.ceil(length / span) + 3 }, rnd);
  return (s: number) => {
    const at = Math.max(0, s / span);
    const i = Math.min(knots.length - 2, Math.floor(at));
    const t = Math.min(1, at - i);
    const ease = t * t * (3 - 2 * t);
    return knots[i] + (knots[i + 1] - knots[i]) * ease;
  };
}

const smooth = (edge: number, v: number) => {
  const t = Math.max(0, Math.min(1, v / edge));
  return t * t * (3 - 2 * t);
};

type Point = [number, number];

/** A closed soft curve through the middle of each side of the polygon. */
function softPath(points: Point[]): string {
  const f = (n: number) => String(Math.round(n * 10) / 10);
  const mid = (a: Point, b: Point): Point => [
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
  ];
  const start = mid(points[points.length - 1], points[0]);
  let d = `M${f(start[0])} ${f(start[1])}`;
  points.forEach((p, i) => {
    const m = mid(p, points[(i + 1) % points.length]);
    d += `Q${f(p[0])} ${f(p[1])} ${f(m[0])} ${f(m[1])}`;
  });
  return `${d}Z`;
}

/** The outline of a drift along the top of a rounded box. */
function driftPath(width: number, radius: number, depth: number, seed: number) {
  const rnd = seeded(seed);
  const r = Math.min(radius, width / 2);
  const reach = 1.16; // how far down the corners it holds, in radians
  const arc = r * reach;
  const flat = width - 2 * r;
  const length = flat + 2 * arc;

  /** Where the edge is at distance s along it, and which way is out. */
  const edge = (s: number): { at: Point; out: Point } => {
    if (s < arc) {
      const a = -Math.PI / 2 - (reach - s / r);
      const out: Point = [Math.cos(a), Math.sin(a)];
      return { at: [r + r * out[0], r + r * out[1]], out };
    }
    if (s <= arc + flat) return { at: [r + s - arc, 0], out: [0, -1] };
    const a = -Math.PI / 2 + (s - arc - flat) / r;
    const out: Point = [Math.cos(a), Math.sin(a)];
    return { at: [width - r + r * out[0], r + r * out[1]], out };
  };

  const broad = noise(rnd, length, 88);
  const lumps = noise(rnd, length, 31);
  // Snow gathers: one or two places are clearly deeper than the rest.
  const mounds = Array.from({ length: width > 420 ? 3 : 2 }, () => ({
    at: length * (0.08 + rnd() * 0.84),
    wide: 34 + rnd() * 46,
    high: 0.35 + rnd() * 0.5,
  }));
  // And hangs over the edge in rounded drops here and there.
  const drops: { at: number; wide: number; deep: number }[] = [];
  for (let s = 26 + rnd() * 40; s < length - 24; s += 30 + rnd() * 78) {
    drops.push({ at: s, wide: 5 + rnd() * 8, deep: 0.25 + rnd() * 0.6 });
  }
  const bell = (d: number, wide: number) => Math.exp(-(d * d) / (2 * wide * wide));

  const top: Point[] = [];
  const bottom: Point[] = [];
  const steps = Math.max(12, Math.round(length / 7));
  for (let i = 0; i <= steps; i++) {
    const s = (length * i) / steps;
    const { at, out } = edge(s);
    // Thins out towards both ends, and where the corner turns away.
    const hold =
      smooth(44, s) * smooth(44, length - s) * Math.pow(Math.max(0, -out[1]), 0.7);
    let up = 0.3 + broad(s) * 0.42 + lumps(s) * 0.26;
    for (const m of mounds) up += m.high * bell(s - m.at, m.wide);
    let down = 0.3; // always over the card's own border
    for (const d of drops) down += d.deep * bell(s - d.at, d.wide);
    const rise = Math.min(ABOVE - 3, depth * up * hold);
    const hang = depth * 0.72 * down * hold;
    top.push([at[0] + out[0] * rise, at[1] + out[1] * rise]);
    bottom.push([at[0] - out[0] * hang, at[1] - out[1] * hang]);
  }
  return softPath([...top, ...bottom.reverse()]);
}

function driftImage(width: number, radius: number, depth: number, seed: number) {
  const d = driftPath(width, radius, depth, seed);
  const w = width + SIDE * 2;
  const h = ABOVE + radius + 4;
  // One shape, laid down in passes: a shadow on the card that fades out as it
  // goes down, then the snow, white on top and turning blue underneath.
  const shadow = [
    [4.2, 0.03],
    [2.9, 0.045],
    [1.8, 0.06],
    [0.9, 0.08],
  ]
    .map(([y, a]) => `<use href="#s" y="${y}" opacity="${a}"/>`)
    .join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${-SIDE} ${-ABOVE} ${w} ${h}" preserveAspectRatio="none">` +
    `<defs><path id="s" d="${d}"/><clipPath id="c"><use href="#s"/></clipPath>` +
    `<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="${-depth}" x2="0" y2="${depth * 0.62}">` +
    `<stop stop-color="#fff"/><stop offset=".42" stop-color="#f3f8fc"/><stop offset="1" stop-color="#c4d9ea"/></linearGradient></defs>` +
    `<g fill="#1d4a6e">${shadow}</g>` +
    `<use href="#s" fill="#cfdfec"/>` +
    `<g clip-path="url(#c)"><use href="#s" y="-.7" fill="url(#g)"/></g></svg>`;
  return { url: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`, h };
}

export type SnowCaps = {
  /** The top edges on screen right now, for the falling flakes. */
  ledges: () => Ledge[];
  stop: () => void;
};

export function startSnowCaps(): SnowCaps {
  const cards = new Map<HTMLElement, { seed: number; width: number }>();
  let count = 0;
  let queued = 0;

  const draw = (card: HTMLElement) => {
    const state = cards.get(card);
    const width = Math.round(card.offsetWidth);
    if (!state || width < 60 || state.width === width) return;
    state.width = width;
    const dock = card.classList.contains("glass-dock");
    const radius = Math.min(
      parseFloat(getComputedStyle(card).borderTopLeftRadius) || 0,
      card.offsetHeight / 2,
    );
    // Deep drifts on the big cards, a dusting on small tiles and the dock.
    const depth = dock ? 4.6 : card.offsetHeight < 90 ? 4.4 : 7.4;
    const { url, h } = driftImage(width, radius, depth, state.seed);
    card.style.setProperty("--drift", url);
    card.style.setProperty("--drift-h", `${h}px`);
    card.dataset.drift = dock ? "dock" : "card";
  };

  const sizes = new ResizeObserver((entries) => {
    for (const e of entries) draw(e.target as HTMLElement);
  });

  const scan = () => {
    queued = 0;
    for (const card of cards.keys()) {
      if (card.isConnected) continue;
      sizes.unobserve(card);
      cards.delete(card);
    }
    for (const card of document.querySelectorAll<HTMLElement>(CARDS)) {
      if (cards.has(card)) continue;
      cards.set(card, { seed: (count += 1) + 6, width: 0 });
      sizes.observe(card);
    }
  };
  const queueScan = () => {
    if (!queued) queued = window.setTimeout(scan, 120);
  };
  const changes = new MutationObserver(queueScan);
  changes.observe(document.body, { childList: true, subtree: true });
  scan();

  return {
    ledges() {
      const found: Ledge[] = [];
      for (const card of cards.keys()) {
        const box = card.getBoundingClientRect();
        if (box.width < 60 || box.top < 4 || box.top > window.innerHeight)
          continue;
        found.push({ x0: box.left + 12, x1: box.right - 12, y: box.top - 2 });
      }
      return found;
    },
    stop() {
      window.clearTimeout(queued);
      changes.disconnect();
      sizes.disconnect();
      for (const card of cards.keys()) {
        card.style.removeProperty("--drift");
        card.style.removeProperty("--drift-h");
        delete card.dataset.drift;
      }
      cards.clear();
    },
  };
}
