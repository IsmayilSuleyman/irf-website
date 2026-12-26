import { FUND_TICKER } from "@/lib/newsTickers";
import { paintArticle } from "@/lib/studio/article";
import {
  asksForSharePrice,
  flowChips,
  paintChips,
  pricedTickers,
} from "@/lib/studio/chips";
import { upperAz } from "@/lib/studio/facts";
import { paletteFor, type Palette } from "@/lib/studio/palette";
import {
  arrowIcon,
  castShadow,
  drawLockup,
  drawMark,
  em,
  fillRR,
  glow,
  layoutRich,
  line,
  linear,
  lockupWidth,
  paintRich,
  photoOf,
  seal,
  type Assets,
  type Ctx,
  type Rect,
} from "@/lib/studio/paint";
import { TEMPLATES } from "@/lib/studio/templates";
import type { FitResult } from "@/lib/studio/text";
import type {
  Brand,
  Format,
  FormatId,
  MotifId,
  PosterSpec,
  StudioData,
} from "@/lib/studio/types";

// One poster, one canvas, any format. The page's anatomy is fixed —
//   logo (+ corner seal) · eyebrow / headline / sub · the template's
//   picture · button + address · small print
// — and the format only decides the arrangement: the three upright sizes
// stack it, 16:9 puts the words left and the picture right. Text is fitted,
// not placed: the headline takes the size its length allows and the
// picture gets whatever height is left, so a long slogan never runs into
// the chart beneath it.
//
// A news item is the exception: it is read rather than glanced at, and
// lib/studio/article.ts lays it out as a news page.

type Layout = {
  padX: number;
  /** Top/bottom margins. The story's are deep: WhatsApp and Instagram
   *  draw their own chrome over the first and last ~230px. */
  top: number;
  bottom: number;
  /** Logo mark height. */
  mark: number;
  /** Corner seal radius. */
  badge: number;
  eyebrow: number;
  headMax: number;
  headMin: number;
  subMax: number;
  gapHead: number;
  gapArt: number;
  gapFoot: number;
  /** Most of the body the words may take before the picture is squeezed. */
  textShare: number;
  minArt: number;
  cta: number;
  legal: number;
  legalLines: number;
};

const LAYOUT: Record<FormatId, Layout> = {
  story: {
    padX: 84, top: 214, bottom: 250, mark: 84, badge: 92, eyebrow: 28,
    headMax: 128, headMin: 60, subMax: 42, gapHead: 72, gapArt: 56, gapFoot: 56,
    textShare: 0.47, minArt: 460, cta: 98, legal: 24, legalLines: 3,
  },
  portrait: {
    padX: 84, top: 84, bottom: 80, mark: 78, badge: 84, eyebrow: 26,
    headMax: 108, headMin: 54, subMax: 37, gapHead: 56, gapArt: 44, gapFoot: 44,
    textShare: 0.46, minArt: 340, cta: 90, legal: 22, legalLines: 2,
  },
  square: {
    padX: 76, top: 70, bottom: 66, mark: 66, badge: 70, eyebrow: 23,
    headMax: 88, headMin: 46, subMax: 31, gapHead: 40, gapArt: 32, gapFoot: 32,
    textShare: 0.48, minArt: 270, cta: 80, legal: 20, legalLines: 2,
  },
  wide: {
    padX: 110, top: 92, bottom: 88, mark: 76, badge: 80, eyebrow: 26,
    headMax: 104, headMin: 54, subMax: 37, gapHead: 0, gapArt: 0, gapFoot: 0,
    textShare: 1, minArt: 0, cta: 90, legal: 22, legalLines: 2,
  },
};

const HEAD = { weight: 900, track: -0.045, lineHeight: 1.04 } as const;
const SUB = { weight: 500, track: 0, lineHeight: 1.4 } as const;
const LEGAL = { weight: 500, track: 0, lineHeight: 1.36 } as const;

// ── Background ───────────────────────────────────────────────────────────

function background(
  ctx: Ctx,
  W: number,
  H: number,
  pal: Palette,
  motif: MotifId,
  fmt: FormatId,
  picture = false,
): void {
  ctx.fillStyle = linear(ctx, 0, 0, W, H, pal.bg);
  ctx.fillRect(0, 0, W, H);
  const m = Math.min(W, H);
  glow(ctx, W * 0.94, H * 0.03, m * 0.9, pal.glowA);
  glow(ctx, W * 0.02, H * 0.99, m * 0.95, pal.glowB);

  const fade = (strength: number) =>
    linear(ctx, 0, H, W, 0, [
      `rgba(${pal.motif},0)`,
      `rgba(${pal.motif},${(pal.motifAlpha * strength * 0.5).toFixed(3)})`,
      `rgba(${pal.motif},${(pal.motifAlpha * strength).toFixed(3)})`,
    ]);

  if (motif === "mark") {
    // A poster-sized mark bleeding off the top-right corner — unless a
    // picture lies there, which would leave only odd pieces of it showing.
    const size = m * (fmt === "wide" ? 1.25 : 1.12);
    const a = `rgba(${pal.motif},${pal.motifAlpha.toFixed(3)})`;
    const b = `rgba(${pal.motif},${(pal.motifAlpha * 0.6).toFixed(3)})`;
    if (!picture) drawMark(ctx, W - m * 0.02, fmt === "story" ? m * 0.42 : m * 0.18, size, a, b);
    // The story keeps its last 250px clear for the apps' own chrome; a
    // second mark there stops that band reading as an unfinished gap.
    if (fmt === "story") drawMark(ctx, m * 0.06, H - m * 0.1, m * 0.86, b, a);
    // The other sizes have text that far down: a small one, in the corner
    // the site address leaves free.
    else if (picture) drawMark(ctx, W - m * 0.03, H - m * 0.03, m * 0.46, b, a);
  } else if (motif === "lines") {
    // The bond certificate's engraving, fading out toward the bottom-left.
    ctx.strokeStyle = fade(1.25);
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = -H; x < W; x += 26) {
      ctx.moveTo(x, H);
      ctx.lineTo(x + H, 0);
    }
    ctx.stroke();
  } else if (motif === "dots") {
    ctx.fillStyle = fade(2.4);
    ctx.beginPath();
    for (let y = 18; y < H; y += 36) {
      for (let x = 18; x < W; x += 36) {
        ctx.moveTo(x + 3, y);
        ctx.arc(x, y, 3, 0, Math.PI * 2);
      }
    }
    ctx.fill();
  }
}

// ── Header ───────────────────────────────────────────────────────────────

function header(
  ctx: Ctx,
  spec: PosterSpec,
  col: Rect,
  L: Layout,
  /** Width the corner (seal or share price) takes out of the line. */
  corner: number,
  assets: Assets | null,
): void {
  // The Manifest poster is about both houses, so it carries both logos.
  const brands: Brand[] =
    spec.template === "manifest"
      ? spec.brand === "irf"
        ? ["irf", "bank"]
        : ["bank", "irf"]
      : [spec.brand];
  const room = col.w - corner;
  const width = (mark: number) =>
    brands.reduce((s, b) => s + lockupWidth(b, mark, assets), 0) +
    (brands.length - 1) * mark * 0.62;
  let mark = L.mark;
  if (width(mark) > room) mark *= room / width(mark);

  const y = col.y + (L.mark - mark) / 2;
  let x = col.x;
  brands.forEach((b, i) => {
    const p = paletteFor(b, spec.style);
    if (i > 0) {
      ctx.fillStyle = paletteFor(spec.brand, spec.style).line;
      ctx.fillRect(x + mark * 0.31 - 1, y + mark * 0.14, 2, mark * 0.72);
      x += mark * 0.62;
    }
    x += drawLockup(ctx, b, x, y, mark, p, assets);
  });
}

// ── Footer ───────────────────────────────────────────────────────────────

/** Button, address and small print, bottom-aligned in `col`; returns its top. */
function footer(ctx: Ctx, spec: PosterSpec, col: Rect, L: Layout, pal: Palette): number {
  const cta = (spec.values.cta ?? "").trim();
  const url = (spec.values.url ?? "").trim();
  const legal = (spec.values.legal ?? "").trim();

  const legalFit = legal
    ? layoutRich(ctx, legal, {
        ...LEGAL,
        maxW: col.w,
        maxH: L.legal * LEGAL.lineHeight * L.legalLines,
        maxSize: L.legal,
        minSize: L.legal * 0.82,
        maxLines: L.legalLines,
      })
    : null;
  const rowH = cta || url ? L.cta : 0;
  const legalH = legalFit?.height ?? 0;
  const gap = rowH > 0 && legalH > 0 ? L.cta * 0.3 : 0;
  const top = col.y + col.h - rowH - gap - legalH;

  if (rowH > 0) {
    const mid = top + rowH / 2;
    let ctaW = 0;
    if (cta) {
      const padX = L.cta * 0.44;
      let size = L.cta * 0.37;
      const icon = size * 0.95;
      const iconGap = size * 0.42;
      const maxText = col.w * 0.76 - padX * 2 - icon - iconGap;
      const natural = em(ctx, cta, 700) * size;
      if (natural > maxText) size = Math.max(size * 0.6, (size * maxText) / natural);
      const textW = em(ctx, cta, 700) * size;
      ctaW = textW + padX * 2 + icon + iconGap;
      const box: Rect = { x: col.x, y: top, w: ctaW, h: rowH };
      castShadow(ctx, box, rowH * 0.3, pal.ctaShadow, 34, 16);
      fillRR(ctx, box, rowH * 0.3, pal.cta);
      line(ctx, cta, col.x + padX, mid + size * 0.36, {
        weight: 700,
        size,
        color: pal.ctaInk,
      });
      arrowIcon(ctx, col.x + padX + textW + iconGap, mid - icon / 2, icon, pal.ctaInk);
    }
    if (url) {
      const size = L.cta * 0.33;
      const room = col.w - ctaW - (ctaW > 0 ? 30 : 0);
      if (room > 140) {
        line(ctx, url, ctaW > 0 ? col.x + col.w : col.x, mid + size * 0.36, {
          weight: 600,
          size,
          color: pal.muted,
          align: ctaW > 0 ? "right" : "left",
          maxW: room,
        });
      }
    }
  }
  if (legalFit) {
    paintRich(ctx, legalFit, col.x, top + rowH + gap, {
      ...LEGAL,
      color: pal.muted,
      accent: pal.muted,
    });
  }
  return top;
}

// ── Words ────────────────────────────────────────────────────────────────

type TextPlan = {
  eyebrow: string;
  eyebrowSize: number;
  eyebrowH: number;
  head: FitResult | null;
  sub: FitResult | null;
  gap: number;
  height: number;
};

function planText(
  ctx: Ctx,
  spec: PosterSpec,
  w: number,
  maxH: number,
  L: Layout,
): TextPlan {
  const eyebrow = upperAz((spec.values.eyebrow ?? "").trim());
  const headline = (spec.values.headline ?? "").trim();
  const subText = (spec.values.sub ?? "").trim();
  const eyebrowH = eyebrow ? L.eyebrow * 2.05 : 0;
  const gap = headline && subText ? L.headMax * 0.24 : 0;

  // The sub is fitted first and the headline gets the rest: a long slogan
  // shrinks before it is allowed to push the supporting line off.
  const sub = subText
    ? layoutRich(ctx, subText, {
        ...SUB,
        maxW: w,
        maxH: Math.max(L.subMax * SUB.lineHeight, maxH * 0.4),
        maxSize: L.subMax,
        minSize: L.subMax * 0.72,
        maxLines: 4,
      })
    : null;
  const head = headline
    ? layoutRich(ctx, headline, {
        ...HEAD,
        maxW: w,
        maxH: Math.max(L.headMin * HEAD.lineHeight, maxH - eyebrowH - gap - (sub?.height ?? 0)),
        maxSize: L.headMax,
        minSize: L.headMin,
        maxLines: 5,
        balance: true,
      })
    : null;
  return {
    eyebrow,
    eyebrowSize: L.eyebrow,
    eyebrowH,
    head,
    sub,
    gap,
    height: eyebrowH + (head?.height ?? 0) + gap + (sub?.height ?? 0),
  };
}

function paintText(ctx: Ctx, plan: TextPlan, x: number, y: number, w: number, pal: Palette): void {
  let cursor = y;
  if (plan.eyebrow) {
    line(ctx, plan.eyebrow, x, cursor + plan.eyebrowSize * 0.96, {
      weight: 700,
      size: plan.eyebrowSize,
      // On the bold surface the accent is plain white — the eyebrow steps back instead.
      color: pal.marker ? pal.muted : pal.accent,
      track: 0.2,
      maxW: w,
    });
    cursor += plan.eyebrowH;
  }
  if (plan.head) {
    paintRich(ctx, plan.head, x, cursor, {
      ...HEAD,
      color: pal.ink,
      accent: pal.accent,
      marker: pal.marker,
    });
    cursor += plan.head.height + plan.gap;
  }
  if (plan.sub) {
    paintRich(ctx, plan.sub, x, cursor, { ...SUB, color: pal.body, accent: pal.ink });
  }
}

// ── The poster ───────────────────────────────────────────────────────────

export type RenderReport = {
  /** The headline or the text didn't fit this size and ends in "…". */
  clipped: boolean;
};

/**
 * Paints `spec` at `fmt` onto `ctx`. `scale` is device pixels per poster
 * pixel: 1 for the export and the main preview, a fraction for thumbnails
 * (the canvas must be fmt.w·scale × fmt.h·scale). Synchronous; `assets`
 * may be null while the wordmarks load — the marks alone are drawn then.
 */
export function renderPoster(
  ctx: Ctx,
  spec: PosterSpec,
  fmt: Format,
  data: StudioData,
  assets: Assets | null,
  scale = 1,
): RenderReport {
  const W = fmt.w;
  const H = fmt.h;
  const L = LAYOUT[fmt.id];
  const pal = paletteFor(spec.brand, spec.style);
  const tpl = TEMPLATES[spec.template];

  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  ctx.shadowColor = "transparent";
  ctx.setLineDash([]);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.clearRect(0, 0, W, H);

  const picture = spec.template === "article" ? photoOf(spec.values.photo) : null;
  background(ctx, W, H, pal, spec.motif, fmt.id, picture !== null && picture !== "failed");

  if (spec.template === "article") {
    const report = paintArticle({
      ctx,
      fmt,
      pal,
      spec,
      data,
      assets,
      footer: (c) => footer(ctx, spec, c, L, pal),
    });
    // «İRF» there is a ticker, and joins the others under the headline.
    const word = asksForSharePrice(spec.values.badge, data)
      ? ""
      : upperAz((spec.values.badge ?? "").trim());
    if (word) {
      const r = L.badge;
      seal(ctx, W - L.padX - r, L.top + r, r, word, pal.cta, pal.ctaInk, pal.ctaShadow);
    }
    ctx.restore();
    return report;
  }

  const box: Rect = { x: L.padX, y: L.top, w: W - L.padX * 2, h: H - L.top - L.bottom };
  const wide = fmt.id === "wide";
  // 16:9 — words in the left column, the picture in the right.
  const col: Rect = wide ? { ...box, w: box.w * 0.46 } : box;

  const badge = (spec.values.badge ?? "").trim();
  const badgeR = L.badge;
  if (asksForSharePrice(badge, data)) {
    // «İRF» in the corner is not a word but the share's live price.
    const chip = flowChips(ctx, pricedTickers(FUND_TICKER, data), "", col.w * 0.62, L.mark * 0.74);
    const x = col.x + col.w - chip.width;
    header(ctx, spec, col, L, chip.width + L.mark * 0.4, assets);
    paintChips(ctx, chip, x, col.y + (L.mark - chip.height) / 2, pal, spec.style);
  } else if (!badge) {
    header(ctx, spec, col, L, 0, assets);
  } else {
    header(ctx, spec, col, L, badgeR * 2 + 24, assets);
    seal(
      ctx,
      col.x + col.w - badgeR,
      col.y + L.mark / 2 + Math.max(0, badgeR - L.mark / 2) * 0.55,
      badgeR,
      upperAz(badge),
      pal.cta,
      pal.ctaInk,
      pal.ctaShadow,
    );
  }

  const footTop = footer(ctx, spec, col, L, pal);
  const headBottom = col.y + L.mark;
  let art: Rect;
  let plan: TextPlan;
  if (wide) {
    const top = headBottom + 40;
    const bottom = footTop - 40;
    plan = planText(ctx, spec, col.w, bottom - top, L);
    paintText(ctx, plan, col.x, top + Math.max(0, (bottom - top - plan.height) / 2), col.w, pal);
    art = { x: box.x + box.w * 0.525, y: box.y, w: box.w * 0.475, h: box.h };
  } else {
    const top = headBottom + L.gapHead;
    const bottom = footTop - L.gapFoot;
    const bodyH = bottom - top;
    const maxText = Math.max(
      L.headMin * 2,
      Math.min(bodyH * L.textShare, bodyH - L.gapArt - L.minArt),
    );
    plan = planText(ctx, spec, col.w, maxText, L);
    paintText(ctx, plan, col.x, top, col.w, pal);
    const artTop = top + plan.height + (plan.height > 0 ? L.gapArt : 0);
    art = { x: col.x, y: artTop, w: col.w, h: Math.max(80, bottom - artTop) };
  }

  ctx.save();
  tpl.art?.({ ctx, r: art, pal, brand: spec.brand, style: spec.style, data, v: spec.values });
  ctx.restore();

  ctx.restore();
  return { clipped: (plan.head?.clipped || plan.sub?.clipped) ?? false };
}
