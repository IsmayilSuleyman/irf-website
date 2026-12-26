import { FUND_TICKER } from "@/lib/newsTickers";
import {
  asksForSharePrice,
  flowChips,
  paintChips,
  pricedTickers,
  quoteDayNote,
  type ChipFlow,
} from "@/lib/studio/chips";
import { upperAz } from "@/lib/studio/facts";
import type { Palette } from "@/lib/studio/palette";
import {
  clamp,
  drawFaded,
  drawLockup,
  drawMark,
  easeFade,
  glow,
  layoutRich,
  line,
  paintRich,
  photoOf,
  withAlpha,
  type Assets,
  type Ctx,
  type Rect,
} from "@/lib/studio/paint";
import type { FitResult } from "@/lib/studio/text";
import type { Format, FormatId, PosterSpec, StudioData } from "@/lib/studio/types";

// The "Xəbər" poster: one post from «Fondumuz haqqında xəbərlər» as a page
// of its own. The other posters sell something, so they lead with a slogan
// and end in a button; a news item is read, so this one is laid out like a
// news page —
//   the picture, melting into the ground · logo and date on one line ·
//   headline · pinned tickers · the text · the site's address.
//
// The words are measured first and the picture gets the height they leave,
// so a long text shrinks the picture before it shrinks itself. Without a
// picture the fund's mark stands in its place.

type Page = {
  padX: number;
  top: number;
  bottom: number;
  /** Where the words may begin: at the highest normally, and at the
   *  highest when a long text needs the room. Upright sizes only. */
  wordsMin: number;
  wordsTight: number;
  /** Where the words begin at the lowest, however short they are. */
  wordsMax: number;
  /** Logo mark height on the masthead line. */
  mark: number;
  kicker: number;
  gapMast: number;
  headMax: number;
  headMin: number;
  gapBody: number;
  bodyMax: number;
  bodyMin: number;
  chip: number;
  gapFoot: number;
  foot: number;
};

const PAGES: Record<FormatId, Page> = {
  // The story's margins stay clear of WhatsApp's and Instagram's own bars;
  // its picture runs up under them, where there is nothing to read.
  story: {
    padX: 84, top: 214, bottom: 250, wordsMin: 640, wordsTight: 430, wordsMax: 1010,
    mark: 74, kicker: 26, gapMast: 60, headMax: 96, headMin: 54, gapBody: 34,
    bodyMax: 42, bodyMin: 28, chip: 66, gapFoot: 44, foot: 28,
  },
  portrait: {
    padX: 80, top: 84, bottom: 70, wordsMin: 430, wordsTight: 290, wordsMax: 720,
    mark: 66, kicker: 24, gapMast: 50, headMax: 84, headMin: 48, gapBody: 28,
    bodyMax: 37, bodyMin: 26, chip: 60, gapFoot: 36, foot: 25,
  },
  square: {
    padX: 72, top: 70, bottom: 56, wordsMin: 330, wordsTight: 220, wordsMax: 560,
    mark: 58, kicker: 22, gapMast: 40, headMax: 68, headMin: 42, gapBody: 22,
    bodyMax: 32, bodyMin: 24, chip: 55, gapFoot: 28, foot: 23,
  },
  wide: {
    padX: 104, top: 92, bottom: 78, wordsMin: 0, wordsTight: 0, wordsMax: 0,
    mark: 72, kicker: 24, gapMast: 0, headMax: 88, headMin: 50, gapBody: 32,
    bodyMax: 37, bodyMin: 26, chip: 60, gapFoot: 44, foot: 26,
  },
};

const HEAD = { weight: 900, track: -0.04, lineHeight: 1.07 } as const;
const BODY = { weight: 500, track: 0, lineHeight: 1.44 } as const;

/** A picture is never enlarged more than this; a small one ends sooner. */
const MAX_ENLARGE = 3.2;

export type Focus = { x: number; y: number };

/** Heads and horns matter more than feet: a little above the middle. */
export const DEFAULT_FOCUS: Focus = { x: 0.5, y: 0.42 };

/** "0.4,0.25" → the point of the picture that has to stay in view. */
export function parseFocus(value: string | undefined): Focus {
  const m = (value ?? "").match(/^(\d(?:\.\d+)?),(\d(?:\.\d+)?)$/);
  if (!m) return DEFAULT_FOCUS;
  return { x: clamp(Number(m[1]), 0, 1), y: clamp(Number(m[2]), 0, 1) };
}

/**
 * The part of a `pw`×`ph` picture that fills an `fw`×`fh` frame, placed so
 * the focal point lands on `anchor` — the spot of the frame that shows best
 * — as far as the picture's edges allow.
 */
export function coverCrop(
  pw: number,
  ph: number,
  fw: number,
  fh: number,
  focus: Focus,
  anchor: Focus,
): Rect {
  const s = Math.max(fw / pw, fh / ph);
  const w = fw / s;
  const h = fh / s;
  return {
    x: clamp(focus.x * pw - anchor.x * w, 0, pw - w),
    y: clamp(focus.y * ph - anchor.y * h, 0, ph - h),
    w,
    h,
  };
}

export type ArticleReport = {
  /** Headline or text was longer than the poster holds and ends in "…". */
  clipped: boolean;
};

export type ArticleEnv = {
  ctx: Ctx;
  fmt: Format;
  pal: Palette;
  spec: PosterSpec;
  data: StudioData;
  assets: Assets | null;
  /** The posters' common footer (button, address, small print), painted
   *  bottom-aligned in the column; returns its top. */
  footer(col: Rect): number;
};

/** The words, measured: everything under the masthead line. */
type Words = {
  head: FitResult | null;
  chips: ChipFlow;
  body: FitResult | null;
  height: number;
};

function measure({ ctx, spec, data }: ArticleEnv, P: Page, w: number, maxH: number): Words {
  const v = spec.values;
  const headline = (v.headline ?? "").trim();
  const text = (v.sub ?? "").trim();
  const pinned = asksForSharePrice(v.badge, data) ? `${v.ticker ?? ""},${FUND_TICKER}` : v.ticker;
  const chips = flowChips(
    ctx,
    pricedTickers(pinned, data),
    quoteDayNote(v.dateIso, data.asOfIso),
    w,
    P.chip,
  );
  const head = headline
    ? layoutRich(ctx, headline, {
        ...HEAD,
        maxW: w,
        // The text is the news: the headline never takes over half of it.
        maxH: text ? maxH * 0.5 : maxH,
        maxSize: P.headMax,
        minSize: P.headMin,
        maxLines: 5,
        balance: true,
      })
    : null;
  const headH = head?.height ?? 0;
  const chipH = chips.height > 0 ? chips.height + (headH > 0 ? P.gapBody : 0) : 0;
  const gap = text && headH + chipH > 0 ? P.gapBody : 0;
  const body = text
    ? layoutRich(ctx, text, {
        ...BODY,
        maxW: w,
        maxH: Math.max(P.bodyMin * BODY.lineHeight, maxH - headH - chipH - gap),
        maxSize: P.bodyMax,
        minSize: P.bodyMin,
        splitWords: true,
      })
    : null;
  return { head, chips, body, height: headH + chipH + gap + (body?.height ?? 0) };
}

const isClipped = (w: Words): boolean => (w.head?.clipped || w.body?.clipped) ?? false;

function paintWords({ ctx, spec, pal }: ArticleEnv, words: Words, x: number, y: number, P: Page): void {
  let cursor = y;
  if (words.head) {
    paintRich(ctx, words.head, x, cursor, {
      ...HEAD,
      color: pal.ink,
      accent: pal.accent,
      marker: pal.marker,
    });
    cursor += words.head.height;
  }
  if (words.chips.height > 0) {
    if (words.head) cursor += P.gapBody;
    paintChips(ctx, words.chips, x, cursor, pal, spec.style);
    cursor += words.chips.height;
  }
  if (words.body) {
    if (cursor > y) cursor += P.gapBody;
    // Read, not glanced at: more contrast than the posters' supporting line.
    paintRich(ctx, words.body, x, cursor, {
      ...BODY,
      color: withAlpha(pal.ink, pal.dark ? 0.84 : 0.74),
      accent: pal.ink,
    });
  }
}

/** Logo on the left, date on the right — the page's masthead line. */
function masthead(e: ArticleEnv, P: Page, x: number, y: number, w: number): void {
  const { ctx, pal, spec } = e;
  const logoW = drawLockup(ctx, spec.brand, x, y, P.mark, pal, e.assets);
  const kicker = upperAz((spec.values.eyebrow ?? "").trim());
  if (!kicker) return;
  line(ctx, kicker, x + w, y + P.mark / 2 + P.kicker * 0.36, {
    weight: 700,
    size: P.kicker,
    color: pal.marker ? pal.muted : pal.accent,
    align: "right",
    track: 0.13,
    maxW: Math.max(80, w - logoW - P.mark * 0.5),
  });
}

/** The address alone on a hairline; anything more takes the common footer. */
function foot(e: ArticleEnv, P: Page, col: Rect): number {
  const { ctx, pal, spec } = e;
  const v = spec.values;
  const url = (v.url ?? "").trim();
  if ((v.cta ?? "").trim() || (v.legal ?? "").trim()) return e.footer(col);
  const bottom = col.y + col.h;
  if (!url) return bottom;
  line(ctx, url, col.x, bottom - P.foot * 0.28, {
    weight: 600,
    size: P.foot,
    color: pal.muted,
    maxW: col.w,
  });
  const top = bottom - P.foot * 2.3;
  ctx.fillStyle = pal.line;
  ctx.fillRect(col.x, top, col.w, 2);
  return top;
}

/** The fund's mark where the picture would be. */
function markHero(e: ArticleEnv, area: Rect): void {
  const size = Math.min(area.h * 0.72, area.w * 0.5, 460);
  if (size < 120) return;
  const cx = area.x + area.w / 2;
  const cy = area.y + area.h / 2;
  glow(e.ctx, cx, cy, size * 1.15, e.pal.glowA);
  drawMark(e.ctx, cx, cy, size, e.pal.markA, e.pal.markB);
}

/** Paints the page onto a poster whose background is already there. */
export function paintArticle(e: ArticleEnv): ArticleReport {
  const { ctx, fmt, pal, spec } = e;
  const P = PAGES[fmt.id];
  const W = fmt.w;
  const H = fmt.h;
  const picture = photoOf(spec.values.photo);
  const hasPicture = picture !== null && picture !== "failed";
  const photo = typeof picture === "object" ? picture : null;
  const focus = parseFocus(spec.values.focus);

  if (fmt.id === "wide") {
    const col: Rect = { x: P.padX, y: P.top, w: W * 0.455 - P.padX, h: H - P.top - P.bottom };
    if (photo) {
      const x = W * 0.4;
      const w = W - x;
      const s = Math.max(w / photo.w, Math.min(H / photo.h, MAX_ENLARGE));
      const h = Math.min(H, Math.ceil(photo.h * s));
      drawFaded(
        ctx,
        photo,
        coverCrop(photo.w, photo.h, w, h, focus, { x: 0.6, y: h < H ? 0.42 : 0.5 }),
        { x, y: 0, w, h },
        { x: easeFade(0.42, 0), y: h < H ? easeFade(0.6, 1) : undefined },
      );
    } else if (!hasPicture) {
      markHero(e, { x: W * 0.5, y: 0, w: W * 0.5 - P.padX * 0.5, h: H });
    }
    const footTop = foot(e, P, col);
    masthead(e, P, col.x, col.y, col.w);
    const top = col.y + P.mark + P.gapFoot;
    const room = footTop - P.gapFoot - top;
    const words = measure(e, P, col.w, room);
    paintWords(e, words, col.x, top + Math.max(0, (room - words.height) / 2), P);
    return { clipped: isClipped(words) };
  }

  const col: Rect = { x: P.padX, y: P.top, w: W - P.padX * 2, h: H - P.top - P.bottom };
  const bottom = foot(e, P, col) - P.gapFoot;
  const lead = P.mark + P.gapMast;
  const fit = (from: number) => measure(e, P, col.w, bottom - from - lead);
  let words = fit(hasPicture ? P.wordsMin : P.top);
  if (hasPicture && isClipped(words)) words = fit(P.wordsTight);
  const start = Math.round(
    clamp(bottom - lead - words.height, hasPicture ? P.wordsTight : P.top, P.wordsMax),
  );

  if (photo) {
    // The picture spans the poster's width. On a dark ground it runs on,
    // fading, behind the masthead line; on a light one a dark picture would
    // turn that line to smoke, so there it is gone just before it. A small
    // file ends higher rather than being blown up.
    const reach = Math.round(start * (pal.dark ? 1.14 : 1));
    const s = Math.max(W / photo.w, Math.min(reach / photo.h, MAX_ENLARGE));
    const h = Math.min(reach, Math.floor(photo.h * s));
    drawFaded(
      ctx,
      photo,
      coverCrop(photo.w, photo.h, W, h, focus, { x: 0.5, y: 0.44 }),
      { x: 0, y: 0, w: W, h },
      { y: easeFade(pal.dark ? 0.5 : 0.64, 1) },
    );
  } else if (!hasPicture) {
    markHero(e, { x: 0, y: P.top, w: W, h: start - P.top - P.gapMast });
  }
  masthead(e, P, col.x, start, col.w);
  paintWords(e, words, col.x, start + lead, P);
  return { clipped: isClipped(words) };
}
