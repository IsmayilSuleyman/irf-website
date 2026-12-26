import type { Palette } from "@/lib/studio/palette";
import {
  fitText,
  glyphs,
  parseRich,
  type FitResult,
  type Word,
} from "@/lib/studio/text";
import type { Brand } from "@/lib/studio/types";

// Canvas primitives for the poster renderer. Plain Canvas 2D on purpose:
// the preview IS the export (one pipeline, so what İsmayıl sees is the PNG
// he gets), it needs no dependency, and it behaves the same in Safari.
// That last part rules out the conveniences Safari lacks or shipped late —
// ctx.letterSpacing, ctx.filter, ctx.roundRect, conic gradients — so
// tracking, blur-like glows and rounded rects are all done by hand here.

export type Ctx = CanvasRenderingContext2D;
export type Rect = { x: number; y: number; w: number; h: number };

export const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));

export const inset = (r: Rect, px: number, py = px): Rect => ({
  x: r.x + px,
  y: r.y + py,
  w: Math.max(0, r.w - 2 * px),
  h: Math.max(0, r.h - 2 * py),
});

/** Glyph count, as a reader would count them (see glyphs). */
export const count = (s: string): number => glyphs(s).length;

// ── Fonts & measuring ────────────────────────────────────────────────────

let family = '"Inter", "Segoe UI", system-ui, sans-serif';
const widths = new Map<string, number>();

/** Point the renderer at the page's real font stack (next/font's hashed
 *  Inter family). Changing it invalidates every cached width. */
export function setPosterFont(next: string): void {
  if (next && next !== family) {
    family = next;
    widths.clear();
  }
}

/** Call when web fonts finish loading: widths measured against the
 *  fallback face are wrong for the real one. */
export function resetTextCache(): void {
  widths.clear();
}

export const fontOf = (weight: number, size: number): string =>
  `${weight} ${size}px ${family}`;

/**
 * Advance width of `text` in em. Canvas text metrics scale linearly with
 * the font size, so each string is measured once at 100px and every fit
 * loop after that is arithmetic.
 */
export function em(ctx: Ctx, text: string, weight: number): number {
  if (!text) return 0;
  const key = `${weight}\u0001${text}`;
  let w = widths.get(key);
  if (w === undefined) {
    ctx.font = fontOf(weight, 100);
    w = ctx.measureText(text).width / 100;
    if (widths.size > 8000) widths.clear();
    widths.set(key, w);
  }
  return w;
}

/** Advance of a tracked run in px (tracking counted after every glyph). */
export const advance = (
  ctx: Ctx,
  text: string,
  weight: number,
  size: number,
  track = 0,
): number => (em(ctx, text, weight) + track * count(text)) * size;

/**
 * Paints one run at the current fillStyle and returns its advance.
 * Tracked text is placed glyph by glyph at the width of its prefix, which
 * keeps the font's kerning — ctx.letterSpacing would be one line, but
 * Safari doesn't have it.
 */
export function drawRun(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  weight: number,
  size: number,
  track = 0,
): number {
  // Measure first, set the font after: em() switches ctx.font to its 100px
  // reference size on a cache miss, and doing that between two glyphs
  // would paint the rest of the run at 100px.
  if (!track) {
    const width = em(ctx, text, weight) * size;
    ctx.font = fontOf(weight, size);
    ctx.fillText(text, x, y);
    return width;
  }
  const chars = glyphs(text);
  const offsets: number[] = [];
  let prefix = "";
  for (let i = 0; i < chars.length; i++) {
    offsets.push((em(ctx, prefix, weight) + track * i) * size);
    prefix += chars[i];
  }
  const width = (em(ctx, text, weight) + track * chars.length) * size;
  ctx.font = fontOf(weight, size);
  for (let i = 0; i < chars.length; i++) ctx.fillText(chars[i], x + offsets[i], y);
  return width;
}

export type LineOptions = {
  weight: number;
  size: number;
  color: string | CanvasGradient;
  align?: "left" | "center" | "right";
  track?: number;
  /** Shrinks the size (never below 55%) so the line fits this width. */
  maxW?: number;
};

/** One line of text, `y` being its baseline. Returns the painted size and width. */
export function line(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  o: LineOptions,
): { size: number; width: number } {
  const track = o.track ?? 0;
  const n = count(text);
  if (n === 0) return { size: o.size, width: 0 };
  // Visible width: the advance minus the tracking after the last glyph.
  const visibleEm = em(ctx, text, o.weight) + track * (n - 1);
  let size = o.size;
  if (o.maxW != null && visibleEm * size > o.maxW) {
    size = Math.max(o.size * 0.55, o.maxW / visibleEm);
  }
  const width = visibleEm * size;
  const x0 = o.align === "center" ? x - width / 2 : o.align === "right" ? x - width : x;
  ctx.fillStyle = o.color;
  drawRun(ctx, text, x0, y, o.weight, size, track);
  return { size, width };
}

// ── Rich blocks (headline, sub, captions) ────────────────────────────────

export type BlockLayout = {
  weight: number;
  track: number;
  maxW: number;
  maxH: number;
  maxSize: number;
  minSize: number;
  lineHeight: number;
  maxLines?: number;
  balance?: boolean;
  splitWords?: boolean;
};

export function layoutRich(ctx: Ctx, text: string, o: BlockLayout): FitResult {
  const wordEm = (word: Word): number => {
    let w = 0;
    for (const seg of word) w += em(ctx, seg.text, o.weight) + o.track * count(seg.text);
    return w;
  };
  return fitText(
    parseRich(text),
    {
      maxW: o.maxW,
      maxH: o.maxH,
      maxSize: o.maxSize,
      minSize: o.minSize,
      lineHeight: o.lineHeight,
      maxLines: o.maxLines,
      balance: o.balance,
      splitWords: o.splitWords,
    },
    wordEm,
    em(ctx, " ", o.weight) + o.track,
  );
}

export type BlockPaint = {
  weight: number;
  track: number;
  lineHeight: number;
  color: string;
  accent: string;
  marker?: string | null;
  align?: "left" | "center";
  /** Box width, needed to centre. */
  boxW?: number;
};

/** Paints a laid-out block with its top-left corner at (x, y). */
export function paintRich(
  ctx: Ctx,
  fit: FitResult,
  x: number,
  y: number,
  o: BlockPaint,
): void {
  const { size } = fit;
  const spaceW = (em(ctx, " ", o.weight) + o.track) * size;
  fit.lines.forEach((words, i) => {
    // Cap-height centred in the line box: Inter's capitals are 0.727em.
    const baseline = y + i * o.lineHeight * size + size * (o.lineHeight / 2 + 0.36);
    type Op = { text: string; accent: boolean; x: number; w: number };
    const ops: Op[] = [];
    let cursor = 0;
    words.forEach((word, wi) => {
      if (wi > 0) cursor += spaceW;
      for (const seg of word) {
        const w = advance(ctx, seg.text, o.weight, size, o.track);
        ops.push({ text: seg.text, accent: seg.accent, x: cursor, w });
        cursor += w;
      }
    });
    const lineW = cursor - o.track * size;
    const x0 = o.align === "center" ? x + ((o.boxW ?? lineW) - lineW) / 2 : x;

    if (o.marker) {
      // One band per run of consecutive accent segments, spaces included.
      let start: number | null = null;
      let end = 0;
      const flush = () => {
        if (start == null) return;
        rrPath(
          ctx,
          x0 + start - size * 0.1,
          baseline - size * 0.82,
          end - start + size * 0.2 - o.track * size,
          size * 1.0,
          size * 0.18,
        );
        ctx.fillStyle = o.marker as string;
        ctx.fill();
        start = null;
      };
      for (const op of ops) {
        if (op.accent) {
          if (start == null) start = op.x;
          end = op.x + op.w;
        } else {
          flush();
        }
      }
      flush();
    }

    for (const op of ops) {
      ctx.fillStyle = op.accent ? o.accent : o.color;
      drawRun(ctx, op.text, x0 + op.x, baseline, o.weight, size, o.track);
    }
  });
}

// ── Shapes ───────────────────────────────────────────────────────────────

/** Rounded-rect sub-path; `rb` rounds the bottom corners differently. */
export function rrPath(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  rb = r,
): void {
  const rt = Math.max(0, Math.min(r, w / 2, h / 2));
  const rbot = Math.max(0, Math.min(rb, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rt, y);
  ctx.lineTo(x + w - rt, y);
  ctx.arcTo(x + w, y, x + w, y + rt, rt);
  ctx.lineTo(x + w, y + h - rbot);
  ctx.arcTo(x + w, y + h, x + w - rbot, y + h, rbot);
  ctx.lineTo(x + rbot, y + h);
  ctx.arcTo(x, y + h, x, y + h - rbot, rbot);
  ctx.lineTo(x, y + rt);
  ctx.arcTo(x, y, x + rt, y, rt);
  ctx.closePath();
}

export function fillRR(
  ctx: Ctx,
  r: Rect,
  radius: number,
  fill: string | CanvasGradient,
): void {
  rrPath(ctx, r.x, r.y, r.w, r.h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** Hairline that stays INSIDE the rect's edge. */
export function strokeRR(
  ctx: Ctx,
  r: Rect,
  radius: number,
  stroke: string,
  lineWidth = 2,
): void {
  const h = lineWidth / 2;
  rrPath(ctx, r.x + h, r.y + h, r.w - lineWidth, r.h - lineWidth, Math.max(0, radius - h));
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

// Shadow blur and offset ignore the canvas transform — a thumbnail drawn
// through ctx.scale(0.2), or a certificate drawn through its own scale,
// would get a full-size shadow. Every shadow here multiplies by the
// transform's current scale instead.
export function scaleOf(ctx: Ctx): number {
  const m = ctx.getTransform();
  return Math.hypot(m.a, m.b);
}

/**
 * A drop shadow that falls only OUTSIDE the shape. The cards are
 * translucent glass, and a plain canvas shadow would show through the
 * card's own fill as a grey smear.
 */
export function castShadow(
  ctx: Ctx,
  r: Rect,
  radius: number,
  color: string,
  blur: number,
  dy: number,
): void {
  const reach = blur * 2 + Math.abs(dy) + 8;
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x - reach, r.y - reach, r.w + reach * 2, r.h + reach * 2);
  const rt = Math.max(0, Math.min(radius, r.w / 2, r.h / 2));
  // Inner sub-path wound the other way: evenodd clips the shape itself out.
  ctx.moveTo(r.x + rt, r.y);
  ctx.arcTo(r.x, r.y, r.x, r.y + rt, rt);
  ctx.lineTo(r.x, r.y + r.h - rt);
  ctx.arcTo(r.x, r.y + r.h, r.x + rt, r.y + r.h, rt);
  ctx.lineTo(r.x + r.w - rt, r.y + r.h);
  ctx.arcTo(r.x + r.w, r.y + r.h, r.x + r.w, r.y + r.h - rt, rt);
  ctx.lineTo(r.x + r.w, r.y + rt);
  ctx.arcTo(r.x + r.w, r.y, r.x + r.w - rt, r.y, rt);
  ctx.closePath();
  ctx.clip("evenodd");
  ctx.shadowColor = color;
  const k = scaleOf(ctx);
  ctx.shadowBlur = blur * k;
  ctx.shadowOffsetY = dy * k;
  ctx.fillStyle = "#000000";
  rrPath(ctx, r.x, r.y, r.w, r.h, radius);
  ctx.fill();
  ctx.restore();
}

/** `color` with its alpha replaced — accepts #rrggbb and rgb()/rgba(). */
export function withAlpha(color: string, alpha: number): string {
  const hex = color.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
  }
  const rgb = color.match(/^rgba?\(([^)]+)\)$/i);
  if (rgb) {
    const [r, g, b] = rgb[1].split(",").map((p) => p.trim());
    return `rgba(${r},${g},${b},${alpha})`;
  }
  return color;
}

/** Soft radial glow fading to nothing — the canvas stand-in for a blurred orb. */
export function glow(ctx: Ctx, x: number, y: number, radius: number, color: string): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, withAlpha(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

export function linear(
  ctx: Ctx,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: readonly string[],
): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach((c, i) => g.addColorStop(stops.length === 1 ? 0 : i / (stops.length - 1), c));
  return g;
}

// ── The brand mark, as geometry ──────────────────────────────────────────
// Traced from public/images/irf-mark.png: four arms, each two trapezoid
// bars facing a central gap, their long edges 20→105 units from the centre
// and 10 units off the arm's axis, 17 thick, cut at 45° on both ends. The
// PNG is 225px — fine in a header, mush as a poster-sized watermark — and
// vectors also let the dark and bold looks recolour it.
//
// Shades alternate so the mark reads as a pinwheel: on the top arm the
// left bar is the deep shade (`a`) and the right the bright one (`b`);
// every quarter turn swaps them. `c`/`d` recolour the horizontal arms —
// the Manifest poster uses that to cross the fund's green with the bank's
// blue.
export function drawMark(
  ctx: Ctx,
  cx: number,
  cy: number,
  size: number,
  a: string,
  b: string,
  c: string = a,
  d: string = b,
): void {
  const G = 10;
  const T = 17;
  const D0 = 20;
  const D1 = 105;
  const k = size / (D1 * 2);
  for (let i = 0; i < 4; i++) {
    const horizontal = i % 2 === 1;
    const deep = horizontal ? c : a;
    const bright = horizontal ? d : b;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((i * Math.PI) / 2);
    ctx.scale(k, k);
    ctx.fillStyle = horizontal ? bright : deep;
    ctx.beginPath();
    ctx.moveTo(-G - T, -(D1 - T));
    ctx.lineTo(-G, -D1);
    ctx.lineTo(-G, -D0);
    ctx.lineTo(-G - T, -(D0 + T));
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = horizontal ? deep : bright;
    ctx.beginPath();
    ctx.moveTo(G, -D1);
    ctx.lineTo(G + T, -(D1 - T));
    ctx.lineTo(G + T, -(D0 + T));
    ctx.lineTo(G, -D0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

// ── Logo lockups ─────────────────────────────────────────────────────────
// The mark is drawn (above); the wordmark is the real lettering, cut out of
// the logo PNG — once as it is (black) and once filled white for the dark
// and bold looks. Coordinates are in the 1118×223 logo file.

const MARK_BOX = { x: 85, y: 5, w: 215, h: 208 };
const WORDMARK_CROP: Record<
  Brand,
  { src: string; sx: number; sy: number; sw: number; sh: number }
> = {
  irf: { src: "/images/irf-logo.png", sx: 361, sy: 13, sw: 617, sh: 180 },
  bank: { src: "/images/ismayilbank-logo.png", sx: 347, sy: 55, sw: 617, sh: 94 },
};

export type Wordmark = {
  black: HTMLCanvasElement;
  white: HTMLCanvasElement;
  w: number;
  h: number;
  /** Offset from the mark box's top-left, in logo-file pixels. */
  dx: number;
  dy: number;
};
export type Assets = Record<Brand, Wordmark>;

function loadImage(src: string, crossOrigin = false): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    if (crossOrigin) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`image failed: ${src}`));
    img.src = src;
  });
}

async function loadWordmark(brand: Brand): Promise<Wordmark> {
  const crop = WORDMARK_CROP[brand];
  const img = await loadImage(crop.src);
  const cut = (white: boolean): HTMLCanvasElement => {
    const c = document.createElement("canvas");
    c.width = crop.sw;
    c.height = crop.sh;
    const cx = c.getContext("2d");
    if (cx) {
      cx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.sw, crop.sh);
      if (white) {
        cx.globalCompositeOperation = "source-in";
        cx.fillStyle = "#ffffff";
        cx.fillRect(0, 0, crop.sw, crop.sh);
      }
    }
    return c;
  };
  return {
    black: cut(false),
    white: cut(true),
    w: crop.sw,
    h: crop.sh,
    dx: crop.sx - MARK_BOX.x,
    dy: crop.sy - MARK_BOX.y,
  };
}

/** Browser only. Both wordmarks, ready to draw. */
export async function loadAssets(): Promise<Assets> {
  const [irf, bank] = await Promise.all([loadWordmark("irf"), loadWordmark("bank")]);
  return { irf, bank };
}

export function lockupWidth(brand: Brand, markH: number, assets: Assets | null): number {
  const k = markH / MARK_BOX.h;
  const wm = assets?.[brand];
  return wm ? (wm.dx + wm.w) * k : MARK_BOX.w * k;
}

/** Mark + wordmark with the mark `markH` tall; returns the lockup's width. */
export function drawLockup(
  ctx: Ctx,
  brand: Brand,
  x: number,
  y: number,
  markH: number,
  pal: Pick<Palette, "markA" | "markB" | "word">,
  assets: Assets | null,
): number {
  const k = markH / MARK_BOX.h;
  drawMark(
    ctx,
    x + (MARK_BOX.w * k) / 2,
    y + markH / 2,
    markH * (210 / MARK_BOX.h),
    pal.markA,
    pal.markB,
  );
  const wm = assets?.[brand];
  if (!wm) return MARK_BOX.w * k;
  ctx.drawImage(
    pal.word === "white" ? wm.white : wm.black,
    x + wm.dx * k,
    y + wm.dy * k,
    wm.w * k,
    wm.h * k,
  );
  return (wm.dx + wm.w) * k;
}

// ── News pictures and ticker logos ───────────────────────────────────────
// Pictures come from the public `news` bucket on another origin. They are
// requested with CORS, so a host that refuses it fails to load instead of
// tainting the canvas (a tainted canvas can't be exported at all). Logos
// arrive as data URLs (lib/studio/tickers.ts) and load the same way.

export type Photo = { image: HTMLCanvasElement; w: number; h: number };
export type PhotoState = Photo | "loading" | "failed";

// A 2752px original has no more to give than this: the largest picture area
// of any size is ~1150×1080. Kept small, and only about three at a time,
// because iOS counts every canvas against one fixed memory budget.
const PHOTO_SHORT_SIDE = 1200;
const PHOTO_LONG_SIDE = 2400;
const PIXELS_KEPT = 8_000_000;
const photos = new Map<string, PhotoState>();

/** What is known about a picture right now; null when there is none. */
export const photoOf = (url: string | undefined): PhotoState | null =>
  url ? (photos.get(url) ?? null) : null;

async function fetchPhoto(url: string): Promise<void> {
  try {
    const img = await loadImage(url, true);
    const short = Math.min(img.naturalWidth, img.naturalHeight);
    const long = Math.max(img.naturalWidth, img.naturalHeight);
    if (!(short > 0)) throw new Error("the picture has no size");
    const k = Math.min(1, PHOTO_SHORT_SIDE / short, PHOTO_LONG_SIDE / long);
    const image = document.createElement("canvas");
    image.width = Math.max(1, Math.round(img.naturalWidth * k));
    image.height = Math.max(1, Math.round(img.naturalHeight * k));
    const cx = image.getContext("2d");
    if (!cx) throw new Error("no canvas");
    cx.imageSmoothingQuality = "high";
    cx.drawImage(img, 0, 0, image.width, image.height);
    photos.set(url, { image, w: image.width, h: image.height });
  } catch (err) {
    console.error("[studio] picture failed:", err);
    photos.set(url, "failed");
  }
  const pixels = (s: PhotoState) => (typeof s === "object" ? s.w * s.h : 0);
  let kept = 0;
  for (const state of photos.values()) kept += pixels(state);
  for (const [old, state] of photos) {
    if (kept <= PIXELS_KEPT) break;
    if (old === url || typeof state !== "object") continue;
    kept -= pixels(state);
    state.image.width = 0; // frees it on iOS at once
    photos.delete(old);
  }
}

const photoJobs = new Map<string, Promise<void>>();

/**
 * Browser only. Settles once the picture is there or has failed; never
 * rejects. Fetched once however many ask; a failed one is tried again.
 */
export function loadPhoto(url: string): Promise<void> {
  const running = photoJobs.get(url);
  if (running) return running;
  const known = photos.get(url);
  photos.delete(url); // re-added at the end of the map: last = used last
  if (known && typeof known === "object") {
    photos.set(url, known);
    return Promise.resolve();
  }
  photos.set(url, "loading");
  const job = fetchPhoto(url).finally(() => photoJobs.delete(url));
  photoJobs.set(url, job);
  return job;
}

/** Opacity along one axis: [position 0–1, alpha] stops. */
export type Fade = [number, number][];

/** From opaque at `from` to nothing at `to` (either way round), eased. */
export function easeFade(from: number, to: number): Fade {
  const STEPS = 8;
  const stops: Fade = [];
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    stops.push([clamp(from + (to - from) * t, 0, 1), 1 - t * t * (3 - 2 * t)]);
  }
  return from <= to ? stops : stops.reverse();
}

let veil: HTMLCanvasElement | null = null;

/**
 * Draws the `crop` of a picture into `frame`, melting into whatever is
 * already painted underneath. The masking happens on one shared off-screen
 * canvas: cutting the picture on the poster itself would cut the poster.
 */
export function drawFaded(
  ctx: Ctx,
  photo: Photo,
  crop: Rect,
  frame: Rect,
  fades: { x?: Fade; y?: Fade },
): void {
  const k = scaleOf(ctx);
  const w = Math.max(1, Math.round(frame.w * k));
  const h = Math.max(1, Math.round(frame.h * k));
  const c = (veil ??= document.createElement("canvas"));
  c.width = w; // also clears it and resets its state
  c.height = h;
  const v = c.getContext("2d");
  if (!v) return;
  v.imageSmoothingQuality = "high";
  v.drawImage(photo.image, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
  v.globalCompositeOperation = "destination-in";
  const mask = (stops: Fade, x1: number, y1: number) => {
    const g = v.createLinearGradient(0, 0, x1, y1);
    for (const [at, alpha] of stops) g.addColorStop(at, `rgba(0,0,0,${alpha.toFixed(3)})`);
    v.fillStyle = g;
    v.fillRect(0, 0, w, h);
  };
  if (fades.y) mask(fades.y, 0, h);
  if (fades.x) mask(fades.x, w, 0);
  ctx.drawImage(c, 0, 0, w, h, frame.x, frame.y, frame.w, frame.h);
}

// ── Small parts ──────────────────────────────────────────────────────────

/** The site's button arrow (→), drawn in a box of `size`. */
export function arrowIcon(ctx: Ctx, x: number, y: number, size: number, color: string): void {
  const u = size / 20;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.3 * u;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(x + 4 * u, y + 10 * u);
  ctx.lineTo(x + 15 * u, y + 10 * u);
  ctx.moveTo(x + 10.5 * u, y + 5.5 * u);
  ctx.lineTo(x + 15 * u, y + 10 * u);
  ctx.lineTo(x + 10.5 * u, y + 14.5 * u);
  ctx.stroke();
  ctx.restore();
}

/** A check mark centred on (cx, cy). */
export function checkIcon(ctx: Ctx, cx: number, cy: number, size: number, color: string): void {
  const u = size / 24;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3 * u;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(cx - 7 * u, cy + 0.5 * u);
  ctx.lineTo(cx - 2.2 * u, cy + 5.2 * u);
  ctx.lineTo(cx + 7.2 * u, cy - 4.6 * u);
  ctx.stroke();
  ctx.restore();
}

export type PillOptions = {
  h: number;
  size: number;
  weight?: number;
  padX?: number;
  fill: string;
  color: string;
  stroke?: string;
  /** Anchor: x is the pill's left edge, centre or right edge. */
  align?: "left" | "center" | "right";
  /** Leading dot colour. */
  dot?: string;
  track?: number;
  maxW?: number;
};

/** A rounded chip with one line of text; `y` is its top. Returns its width. */
export function pill(ctx: Ctx, text: string, x: number, y: number, o: PillOptions): number {
  const weight = o.weight ?? 600;
  const padX = o.padX ?? o.h * 0.42;
  const track = o.track ?? 0;
  const dotW = o.dot ? o.h * 0.5 : 0;
  let size = o.size;
  const visibleEm = em(ctx, text, weight) + track * Math.max(0, count(text) - 1);
  if (o.maxW != null) {
    const room = o.maxW - padX * 2 - dotW;
    if (visibleEm * size > room) size = Math.max(o.size * 0.6, room / visibleEm);
  }
  const w = visibleEm * size + padX * 2 + dotW;
  const x0 = o.align === "center" ? x - w / 2 : o.align === "right" ? x - w : x;
  const box = { x: x0, y, w, h: o.h };
  fillRR(ctx, box, o.h / 2, o.fill);
  if (o.stroke) strokeRR(ctx, box, o.h / 2, o.stroke, 2);
  if (o.dot) {
    ctx.fillStyle = o.dot;
    ctx.beginPath();
    ctx.arc(x0 + padX + o.h * 0.12, y + o.h / 2, o.h * 0.13, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = o.color;
  drawRun(ctx, text, x0 + padX + dotW, y + o.h / 2 + size * 0.36, weight, size, track);
  return w;
}

/** The corner sticker: a scalloped seal with a short word across it. */
export function seal(
  ctx: Ctx,
  cx: number,
  cy: number,
  radius: number,
  text: string,
  fill: string,
  ink: string,
  shadow: string,
): void {
  const points = 18;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((12 * Math.PI) / 180);
  ctx.shadowColor = shadow;
  const k = scaleOf(ctx);
  ctx.shadowBlur = 26 * k;
  ctx.shadowOffsetY = 10 * k;
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? radius : radius * 0.9;
    const a = (i * Math.PI) / points;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.lineJoin = "round";
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = withAlpha(ink, 0.28);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.76, 0, Math.PI * 2);
  ctx.stroke();

  // One or two lines, whichever lets the lettering run larger.
  const words = text.split(/\s+/).filter(Boolean);
  const half = Math.ceil(words.length / 2);
  const twoLine =
    words.length > 1 ? [words.slice(0, half).join(" "), words.slice(half).join(" ")] : null;
  const fitSize = (lines: string[], maxSize: number) => {
    let size = maxSize;
    for (const l of lines) {
      const visibleEm = em(ctx, l, 900) - 0.01 * Math.max(0, count(l) - 1);
      if (visibleEm > 0) size = Math.min(size, (radius * 1.34) / visibleEm);
    }
    return size;
  };
  const oneSize = fitSize([text], radius * 0.62);
  const twoSize = twoLine ? fitSize(twoLine, radius * 0.4) : 0;
  const lines = twoLine && twoSize * 1.25 > oneSize ? twoLine : [text];
  const size = lines.length === 2 ? twoSize : oneSize;
  lines.forEach((l, i) => {
    const offset = lines.length === 2 ? (i === 0 ? -size * 0.56 : size * 0.56) : 0;
    line(ctx, l, 0, offset + size * 0.36, {
      weight: 900,
      size,
      color: ink,
      align: "center",
      track: -0.01,
    });
  });
  ctx.restore();
}
