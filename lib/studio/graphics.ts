import type { ProductTerm } from "@/lib/bankTermsData";
import { sectorColor } from "@/lib/sectorColors";
import { USD_TO_AZN } from "@/lib/portfolio";
import {
  OTHER_SECTOR,
  azDate,
  azn,
  creditRows,
  looseNumber,
  ratePct,
  sampleTerms,
  signedPct,
  upperAz,
  type RateRow,
} from "@/lib/studio/facts";
import { HOUSE, type Palette } from "@/lib/studio/palette";
import {
  castShadow,
  checkIcon,
  clamp,
  count,
  drawMark,
  drawRun,
  em,
  fillRR,
  glow,
  inset,
  layoutRich,
  line,
  linear,
  paintRich,
  pill,
  rrPath,
  scaleOf,
  strokeRR,
  withAlpha,
  type Ctx,
  type Rect,
} from "@/lib/studio/paint";
import type {
  AssetFact,
  AssetKey,
  Brand,
  NavDot,
  PeriodFact,
  PeriodId,
  SectorSlice,
  StudioData,
  StyleId,
} from "@/lib/studio/types";

// The picture half of each template. Every function here draws into the
// rect it is handed and nothing else — the layout (lib/studio/render.ts)
// decides that rect per format, anywhere from a wide strip on the square
// post to a tall column on the 16:9 one, so each graphic arranges itself
// by the rect's shape: side by side when it is wide, stacked when not.
//
// The charts read the live figures straight from `data` (the rate ladder,
// the unit-price line, the sector ring are never typed in), while every
// word and headline number comes from `v`, the poster's editable values.

export type GEnv = {
  ctx: Ctx;
  r: Rect;
  pal: Palette;
  brand: Brand;
  style: StyleId;
  data: StudioData;
  v: Record<string, string>;
};

// Above this aspect ratio a card lays its two parts side by side. Set so
// that a nearly square card (a story under a one-line headline) stacks
// them and fills its height, instead of floating a short row in the middle.
const SIDE_BY_SIDE = 1.6;
const isWide = (r: Rect, at = SIDE_BY_SIDE): boolean => r.w / r.h > at;

/**
 * Two parts of a rect: side by side when it is wide, stacked otherwise.
 * `wideAt` is the aspect ratio where the switch happens — a graphic whose
 * second part wants the full width (the week strip) raises it.
 */
function split(
  r: Rect,
  wideShare: number,
  tallShare: number,
  wideAt = SIDE_BY_SIDE,
): [Rect, Rect] {
  const gap = clamp(Math.min(r.w, r.h) * 0.09, 22, 60);
  if (isWide(r, wideAt)) {
    const w = (r.w - gap) * wideShare;
    return [
      { x: r.x, y: r.y, w, h: r.h },
      { x: r.x + w + gap, y: r.y, w: r.w - w - gap, h: r.h },
    ];
  }
  const h = (r.h - gap) * tallShare;
  return [
    { x: r.x, y: r.y, w: r.w, h },
    { x: r.x, y: r.y + h + gap, w: r.w, h: r.h - h - gap },
  ];
}

/** The glass card most graphics sit in; returns its padded inside. */
function panel(g: GEnv, r: Rect = g.r): Rect {
  const radius = clamp(Math.min(r.w, r.h) * 0.13, 28, 56);
  castShadow(g.ctx, r, radius, g.pal.cardShadow, 70, 30);
  fillRR(g.ctx, r, radius, g.pal.card);
  strokeRR(g.ctx, r, radius, g.pal.cardBorder, 2);
  return inset(r, clamp(Math.min(r.w, r.h) * 0.115, 30, 60));
}

function emptyNote(g: GEnv, r: Rect, text: string): void {
  line(g.ctx, text, r.x + r.w / 2, r.y + r.h / 2, {
    weight: 500,
    size: clamp(r.h * 0.1, 20, 30),
    color: g.pal.cardMuted,
    align: "center",
    maxW: r.w,
  });
}

// ── Shared parts ─────────────────────────────────────────────────────────

/**
 * The headline number: a small label, the figure in the brand gradient
 * (a trailing ₼ steps down in size, a suffix like "-dək" rides the
 * baseline) and a caption. Sizes itself to whatever rect it gets.
 */
function heroFigure(g: GEnv, r: Rect, align: "left" | "center"): void {
  const { ctx, pal, v } = g;
  const label = upperAz((v.figureLabel ?? "").trim());
  const note = (v.figureNote ?? "").trim();
  const caption = (v.caption ?? "").trim();
  const raw = (v.figure ?? "").trim() || "—";
  const unitMatch = raw.match(/^(.*\S)\s*₼$/);
  const main = unitMatch ? unitMatch[1] : raw;
  const unit = unitMatch ? "₼" : "";

  const labelSize = clamp(r.h * 0.09, 22, 30);
  const capSize = clamp(r.h * 0.085, 24, 32);
  const labelH = label ? labelSize * 2 : 0;
  const capFit = caption
    ? layoutRich(ctx, caption, {
        weight: 500,
        track: 0,
        maxW: r.w,
        maxH: capSize * 1.32 * 2,
        maxSize: capSize,
        minSize: capSize * 0.72,
        lineHeight: 1.32,
        maxLines: 2,
        balance: true,
      })
    : null;
  const capH = capFit ? capFit.height + capSize * 0.5 : 0;

  const TRACK = -0.055;
  const BOX = 0.9; // the figure's line box, in em
  const mainEm = em(ctx, main, 900) + TRACK * count(main);
  const unitEm = unit ? 0.1 + em(ctx, unit, 700) * 0.52 : 0;
  const noteEm = note ? 0.07 + em(ctx, note, 700) * 0.27 : 0;
  const totalEm = Math.max(0.2, mainEm + unitEm + noteEm);
  const size = Math.max(28, Math.min((r.h - labelH - capH) / BOX, r.w / totalEm, 400));
  const totalW = totalEm * size;
  const cx = r.x + r.w / 2;
  const x0 = align === "center" ? cx - totalW / 2 : r.x;
  let y = r.y + Math.max(0, (r.h - (labelH + size * BOX + capH)) / 2);

  if (label) {
    line(ctx, label, align === "center" ? cx : r.x, y + labelSize * 1.05, {
      weight: 700,
      size: labelSize,
      color: pal.cardMuted,
      align,
      track: 0.16,
      maxW: r.w,
    });
    y += labelH;
  }

  const baseline = y + size * 0.8;
  const mainW = mainEm * size;
  ctx.fillStyle = linear(ctx, x0, baseline - size * 0.74, x0 + mainW, baseline, pal.figure);
  drawRun(ctx, main, x0, baseline, 900, size, TRACK);
  let cursor = x0 + mainW;
  if (unit) {
    ctx.fillStyle = pal.cardMuted;
    cursor += size * 0.1;
    cursor += drawRun(ctx, unit, cursor, baseline, 700, size * 0.52);
  }
  if (note) {
    ctx.fillStyle = pal.cardBody;
    drawRun(ctx, note, cursor + size * 0.07, baseline, 700, size * 0.27);
  }
  y += size * BOX;

  if (capFit) {
    paintRich(ctx, capFit, r.x, y + capSize * 0.2, {
      weight: 500,
      track: 0,
      lineHeight: 1.32,
      color: pal.cardBody,
      accent: pal.accent,
      align,
      boxW: r.w,
    });
  }
}

/** Rate tiers as rising bars, the best one lit. */
function ladder(g: GEnv, r: Rect, tiers: ProductTerm[]): void {
  const { ctx, pal } = g;
  const picks = sampleTerms(tiers, 6);
  const n = picks.length;
  if (n === 0) {
    emptyNote(g, r, "Şərtlər əlçatan deyil");
    return;
  }
  const GAP = 0.34;
  const barW = Math.min(r.w / (n + (n - 1) * GAP), r.h * 0.55, 190);
  const totalW = barW * (n + (n - 1) * GAP);
  const x0 = r.x + (r.w - totalW) / 2;
  const valSize = clamp(barW * 0.34, 26, 42);
  const termSize = clamp(barW * 0.27, 22, 30);
  const top = r.y + valSize * 1.7;
  const bottom = r.y + r.h - termSize * 2.1;
  const maxH = Math.max(12, bottom - top);
  const maxRate = Math.max(...picks.map((p) => p.annualRatePct), 0.0001);
  let hi = 0;
  picks.forEach((p, i) => {
    if (p.annualRatePct >= picks[hi].annualRatePct) hi = i;
  });

  picks.forEach((p, i) => {
    const h = maxH * (0.3 + 0.7 * (p.annualRatePct / maxRate));
    const x = x0 + i * barW * (1 + GAP);
    const y = bottom - h;
    rrPath(ctx, x, y, barW, h, Math.min(barW * 0.24, 24), Math.min(barW * 0.1, 10));
    ctx.fillStyle =
      i === hi
        ? linear(ctx, 0, y, 0, bottom, pal.bar)
        : `rgba(${pal.tint},${(0.16 + 0.3 * (n > 1 ? i / (n - 1) : 1)).toFixed(3)})`;
    ctx.fill();
    line(ctx, ratePct(p.annualRatePct), x + barW / 2, y - valSize * 0.5, {
      weight: 800,
      size: valSize,
      color: i === hi ? pal.accent : pal.cardBody,
      align: "center",
      track: -0.02,
    });
    line(ctx, `${p.termMonths} ay`, x + barW / 2, bottom + termSize * 1.45, {
      weight: 600,
      size: termSize,
      color: pal.cardMuted,
      align: "center",
    });
  });
}

/** Term → rate rows, the first (cheapest) one highlighted. */
function rateRows(g: GEnv, r: Rect, rows: RateRow[]): void {
  const { ctx, pal } = g;
  const n = rows.length;
  if (n === 0) {
    emptyNote(g, r, "Şərtlər əlçatan deyil");
    return;
  }
  const gap = clamp(r.h * 0.04, 8, 18);
  const rowH = Math.min((r.h - gap * (n - 1)) / n, 124);
  const size = clamp(rowH * 0.31, 24, 36);
  let y = r.y + (r.h - (n * rowH + (n - 1) * gap)) / 2;
  for (const row of rows) {
    const box = { x: r.x, y, w: r.w, h: rowH };
    const radius = Math.min(rowH * 0.32, 30);
    if (row.hi) {
      fillRR(ctx, box, radius, pal.soft);
      strokeRR(ctx, box, radius, withAlpha(pal.accent, 0.4), 2);
    } else {
      strokeRR(ctx, box, radius, pal.line, 2);
    }
    const base = y + rowH / 2 + size * 0.36;
    const padX = rowH * 0.36;
    line(ctx, row.term, r.x + padX, base, {
      weight: 600,
      size,
      color: row.hi ? pal.cardInk : pal.cardBody,
      maxW: r.w * 0.55,
    });
    line(ctx, row.rate, r.x + r.w - padX, base + size * 0.03, {
      weight: 800,
      size: size * 1.18,
      color: row.hi ? pal.accent : pal.cardInk,
      align: "right",
      track: -0.02,
    });
    y += rowH + gap;
  }
}

// ── İsmayılBank ──────────────────────────────────────────────────────────

export function depositArt(g: GEnv): void {
  const inner = panel(g);
  const [a, b] = split(inner, 0.46, 0.44);
  heroFigure(g, a, isWide(inner) ? "left" : "center");
  ladder(g, b, g.data.deposit);
}

export function creditArt(g: GEnv): void {
  const inner = panel(g);
  const [a, b] = split(inner, 0.42, 0.44);
  heroFigure(g, a, isWide(inner) ? "left" : "center");
  rateRows(g, b, creditRows(g.data.credit));
}

/** Three linked steps — how a bond pays, under the certificate. */
function stepsRow(g: GEnv, r: Rect, steps: string[]): void {
  const { ctx, pal } = g;
  const n = steps.length;
  const d = clamp(r.h * 0.34, 40, 64);
  const size = clamp(r.h * 0.15, 20, 28);
  const colW = r.w / n;
  const cy = r.y + d / 2 + 6;
  // Dashes only BETWEEN the discs: their fill is translucent, so a line
  // running underneath would show through.
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 3;
  ctx.setLineDash([4, 12]);
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i < n - 1; i++) {
    ctx.moveTo(r.x + colW * (i + 0.5) + d / 2 + 14, cy);
    ctx.lineTo(r.x + colW * (i + 1.5) - d / 2 - 14, cy);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineCap = "butt";
  steps.forEach((label, i) => {
    const cx = r.x + colW * (i + 0.5);
    ctx.beginPath();
    ctx.arc(cx, cy, d / 2, 0, Math.PI * 2);
    ctx.fillStyle = pal.soft;
    ctx.fill();
    ctx.strokeStyle = withAlpha(pal.accent, 0.45);
    ctx.lineWidth = 2;
    ctx.stroke();
    line(ctx, String(i + 1), cx, cy + d * 0.17, {
      weight: 800,
      size: d * 0.46,
      color: pal.accent,
      align: "center",
    });
    line(ctx, label, cx, cy + d / 2 + size * 1.5, {
      weight: 600,
      size,
      color: pal.body,
      align: "center",
      maxW: colW - 16,
    });
  });
}

export function bondArt(g: GEnv): void {
  const { ctx, r, v, style } = g;
  // On the brand-blue surface a blue certificate would vanish: there it
  // prints as white paper with navy ink instead.
  const paper = style === "bold";
  const ASPECT = 1.6;
  const tall = !isWide(r);
  const stepsH = tall ? clamp(r.h * 0.2, 130, 190) : 0;
  const area: Rect = { x: r.x, y: r.y, w: r.w, h: r.h - stepsH };
  const cw = Math.min(area.w * 0.92, area.h * 0.84 * ASPECT);
  const k = cw / 800;
  const cx = area.x + area.w / 2;
  const cy = area.y + area.h / 2;
  const face = paper
    ? ["#ffffff", "#f1f5ff", "#e2eaff"]
    : ["#2b55c4", "#1d3d92", "#142a68"];
  const ink = paper ? "#142a68" : "#ffffff";
  const a = (alpha: number) => withAlpha(ink, alpha);
  const shadow = paper ? "rgba(6,14,44,0.36)" : "rgba(10,25,60,0.45)";
  const box: Rect = { x: 0, y: 0, w: 800, h: 500 };

  // A second certificate peeking out behind — the series is a stack of them.
  ctx.save();
  ctx.translate(cx + 30 * k, cy + 14 * k);
  ctx.rotate((5.5 * Math.PI) / 180);
  ctx.scale(k, k);
  ctx.translate(-400, -250);
  ctx.globalAlpha = paper ? 0.55 : 0.5;
  castShadow(ctx, box, 34, shadow, 30, 14);
  fillRR(ctx, box, 34, linear(ctx, 0, 0, 800, 500, face));
  ctx.restore();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-4 * Math.PI) / 180);
  ctx.scale(k, k);
  ctx.translate(-400, -250);
  castShadow(ctx, box, 34, shadow, 60, 30);
  fillRR(ctx, box, 34, linear(ctx, 0, 0, 800, 500, face));

  // Card art, as on /bonds: a glow, a fine engraving, a watermark ₼, a frame.
  ctx.save();
  rrPath(ctx, 0, 0, 800, 500, 34);
  ctx.clip();
  glow(ctx, 730, 10, 320, paper ? "rgba(47,97,216,0.18)" : "rgba(125,211,252,0.32)");
  ctx.strokeStyle = a(0.07);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let x = -500; x < 800; x += 13) {
    ctx.moveTo(x, 500);
    ctx.lineTo(x + 500, 0);
  }
  ctx.stroke();
  line(ctx, "₼", 800 - 14, 500 + 70, { weight: 900, size: 380, color: a(0.07), align: "right" });
  ctx.restore();
  strokeRR(ctx, { x: 14, y: 14, w: 772, h: 472 }, 24, a(0.16), 2);

  const PAD = 52;
  line(ctx, "İSMAYILBANK · İSTİQRAZ SERTİFİKATI", PAD, 80, {
    weight: 600,
    size: 17,
    color: a(0.66),
    track: 0.2,
    maxW: 430,
  });
  if (v.maturity?.trim()) {
    pill(ctx, v.maturity.trim(), 800 - PAD, 48, {
      h: 48,
      size: 21,
      fill: a(paper ? 0.08 : 0.16),
      color: a(0.92),
      align: "right",
      maxW: 250,
    });
  }

  // Nominal on the right, the series name takes what is left.
  const nominal = (v.nominal ?? "").trim();
  const nomMatch = nominal.match(/^(.*\S)\s*₼$/);
  const nomMain = nomMatch ? nomMatch[1] : nominal;
  let nomLeft = 800 - PAD;
  if (nomMain) {
    if (nomMatch) {
      const unit = line(ctx, "₼", nomLeft, 236, {
        weight: 600,
        size: 44,
        color: a(0.6),
        align: "right",
      });
      nomLeft -= unit.width + 10;
    }
    const num = line(ctx, nomMain, nomLeft, 236, {
      weight: 700,
      size: 88,
      color: ink,
      align: "right",
      track: -0.035,
      maxW: 330,
    });
    nomLeft -= num.width;
  }
  line(ctx, (v.series ?? "").trim() || "İstiqraz", PAD, 224, {
    weight: 700,
    size: 56,
    color: ink,
    track: -0.025,
    maxW: Math.max(160, nomLeft - PAD - 28),
  });
  line(ctx, "1 ədədin nominalı", PAD, 268, { weight: 500, size: 24, color: a(0.62) });

  let chipX = PAD;
  [v.rate, v.coupon].forEach((chip, i) => {
    const text = (chip ?? "").trim();
    if (!text) return;
    chipX +=
      pill(ctx, text, chipX, 372, {
        h: 66,
        size: 28,
        fill: a(paper ? 0.07 : 0.13),
        color: i === 0 ? (paper ? "#2f61d8" : "#bae6fd") : a(0.88),
        maxW: 800 - PAD - chipX,
      }) + 12;
  });
  ctx.restore();

  if (tall) {
    stepsRow(g, { x: r.x, y: r.y + r.h - stepsH + 20, w: r.w, h: stepsH - 20 }, [
      "Al",
      "Kupon yığ",
      "Nominalı geri al",
    ]);
  }
}

/** A week of daily claims: five taken, today waiting, tomorrow ahead. */
function weekStrip(g: GEnv, r: Rect): void {
  const { ctx, pal } = g;
  const days = ["B.e", "Ç.a", "Ç", "C.a", "C", "Ş", "B"];
  const DONE = 5;
  const n = days.length;
  const gap = clamp(r.w * 0.022, 6, 22);
  const d = Math.min((r.w - gap * (n - 1)) / n, r.h * 0.6, 118);
  const totalW = n * d + (n - 1) * gap;
  const x0 = r.x + (r.w - totalW) / 2;
  const labelSize = clamp(d * 0.27, 20, 26);
  const cy = r.y + (r.h - (d + labelSize * 2)) / 2 + d / 2;

  // Links only in the gaps between discs (see stepsRow).
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i < n - 1; i++) {
    const right = x0 + d + i * (d + gap);
    ctx.moveTo(right + 1, cy);
    ctx.lineTo(right + gap - 1, cy);
  }
  ctx.stroke();

  days.forEach((label, i) => {
    const cx = x0 + d / 2 + i * (d + gap);
    if (i === DONE) glow(ctx, cx, cy, d * 0.95, `rgba(${pal.tint},0.30)`);
    ctx.beginPath();
    ctx.arc(cx, cy, d / 2, 0, Math.PI * 2);
    if (i < DONE) {
      ctx.fillStyle = linear(ctx, 0, cy - d / 2, 0, cy + d / 2, pal.bar);
      ctx.fill();
      checkIcon(ctx, cx, cy, d * 0.56, pal.ctaInk);
    } else {
      if (i === DONE) {
        ctx.fillStyle = pal.soft;
        ctx.fill();
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = Math.max(3, d * 0.05);
        ctx.stroke();
        line(ctx, "+", cx, cy + d * 0.19, {
          weight: 700,
          size: d * 0.54,
          color: pal.accent,
          align: "center",
        });
      } else {
        ctx.strokeStyle = pal.line;
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }
    line(ctx, label, cx, cy + d / 2 + labelSize * 1.5, {
      weight: i === DONE ? 700 : 600,
      size: labelSize,
      color: i === DONE ? pal.accent : pal.cardMuted,
      align: "center",
    });
  });
}

export function rewardArt(g: GEnv): void {
  const inner = panel(g);
  // The week wants the card's full width: stacked unless it is a strip.
  const WIDE_AT = 2.6;
  const [a, b] = split(inner, 0.4, 0.5, WIDE_AT);
  heroFigure(g, a, isWide(inner, WIDE_AT) ? "left" : "center");
  weekStrip(g, b);
}

/** The bank's liquidity ratio on a half-dial. */
export function trustArt(g: GEnv): void {
  const inner = panel(g);
  const { ctx, pal, v, data } = g;
  const label = upperAz((v.figureLabel ?? "").trim());
  const caption = (v.caption ?? "").trim();
  const figure = (v.figure ?? "").trim() || "—";
  const pct = clamp(looseNumber(figure) ?? data.liquidityPct ?? 0, 0, 100);

  const labelSize = clamp(inner.h * 0.06, 22, 28);
  const capSize = clamp(inner.h * 0.058, 24, 30);
  const below = (label ? labelSize * 2 : 0) + (caption ? capSize * 1.8 : 0);
  // Stroke is 0.17·R, so the dial needs 2.17·R across and 1.085·R up.
  const R = Math.max(40, Math.min(inner.w / 2.17, (inner.h - below) / 1.085));
  const sw = R * 0.17;
  const cx = inner.x + inner.w / 2;
  const top = inner.y + (inner.h - (R + sw / 2 + below)) / 2;
  const cy = top + R + sw / 2;

  ctx.lineCap = "round";
  ctx.lineWidth = sw;
  ctx.strokeStyle = pal.soft;
  ctx.beginPath();
  ctx.arc(cx, cy, R, Math.PI, Math.PI * 2);
  ctx.stroke();
  if (pct > 0) {
    // Status colours left to right — late red, warn amber, paid green.
    ctx.strokeStyle = linear(ctx, cx - R, 0, cx + R, 0, ["#e0566b", "#e2a03a", "#22a652"]);
    ctx.beginPath();
    ctx.arc(cx, cy, R, Math.PI, Math.PI + (Math.PI * pct) / 100);
    ctx.stroke();
  }
  ctx.lineCap = "butt";

  line(ctx, figure, cx, cy - R * 0.04, {
    weight: 900,
    size: R * 0.56,
    color: linear(ctx, cx - R * 0.5, cy - R * 0.5, cx + R * 0.5, cy, pal.figure),
    align: "center",
    track: -0.05,
    maxW: R * 1.36,
  });
  let y = cy + sw / 2;
  if (label) {
    line(ctx, label, cx, y + labelSize * 1.5, {
      weight: 700,
      size: labelSize,
      color: pal.cardMuted,
      align: "center",
      track: 0.16,
      maxW: inner.w,
    });
    y += labelSize * 2;
  }
  if (caption) {
    line(ctx, caption, cx, y + capSize * 1.3, {
      weight: 500,
      size: capSize,
      color: pal.cardBody,
      align: "center",
      maxW: inner.w,
    });
  }
}

// ── İsmayıl Rifah Fondu ──────────────────────────────────────────────────

/** A price series over the chosen period, as an area line. */
function navChart(g: GEnv, r: Rect, pts: NavDot[]): void {
  const { ctx, pal } = g;
  const dateSize = clamp(r.h * 0.075, 21, 26);
  const plot: Rect = { x: r.x, y: r.y + 12, w: r.w, h: r.h - dateSize * 2.3 - 12 };
  if (pts.length < 2 || plot.h < 20) {
    emptyNote(g, r, "Qiymət tarixçəsi toplanır");
    return;
  }
  const first = pts[0];
  const last = pts[pts.length - 1];
  const prices = pts.map((p) => p.p);
  const lo = Math.min(...prices);
  const span = Math.max(...prices) - lo || 1;
  // Placed by date, not by index: a gap in the record must not bend the line.
  const t0 = Date.parse(first.d);
  const tSpan = Date.parse(last.d) - t0 || 1;
  const X = (d: string) => plot.x + ((Date.parse(d) - t0) / tSpan) * plot.w;
  const Y = (p: number) => plot.y + plot.h * 0.07 + (1 - (p - lo) / span) * plot.h * 0.86;
  const trace = () => {
    ctx.beginPath();
    pts.forEach((p, i) => {
      if (i === 0) ctx.moveTo(X(p.d), Y(p.p));
      else ctx.lineTo(X(p.d), Y(p.p));
    });
  };

  // Where the period started, as a dashed reference.
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 10]);
  ctx.beginPath();
  ctx.moveTo(plot.x, Y(first.p));
  ctx.lineTo(plot.x + plot.w, Y(first.p));
  ctx.stroke();
  ctx.setLineDash([]);

  trace();
  ctx.lineTo(plot.x + plot.w, plot.y + plot.h);
  ctx.lineTo(plot.x, plot.y + plot.h);
  ctx.closePath();
  ctx.fillStyle = linear(ctx, 0, plot.y, 0, plot.y + plot.h, [
    `rgba(${pal.tint},0.30)`,
    `rgba(${pal.tint},0)`,
  ]);
  ctx.fill();

  trace();
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = clamp(r.h * 0.017, 4, 7);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.lineCap = "butt";

  const ex = X(last.d);
  const ey = Y(last.p);
  const dot = clamp(r.h * 0.03, 9, 13);
  glow(ctx, ex, ey, dot * 4.2, `rgba(${pal.tint},0.38)`);
  ctx.beginPath();
  ctx.arc(ex, ey, dot, 0, Math.PI * 2);
  ctx.fillStyle = pal.accent;
  ctx.fill();
  ctx.strokeStyle = pal.dark ? "rgba(255,255,255,0.92)" : "#ffffff";
  ctx.lineWidth = dot * 0.42;
  ctx.stroke();

  const dateY = r.y + r.h - dateSize * 0.4;
  line(ctx, azDate(first.d, true), plot.x, dateY, {
    weight: 500,
    size: dateSize,
    color: pal.cardMuted,
  });
  line(ctx, azDate(last.d, true), plot.x + plot.w, dateY, {
    weight: 500,
    size: dateSize,
    color: pal.cardMuted,
    align: "right",
  });
}

/** The points of `nav` since the period's reference day. */
function since(
  nav: NavDot[],
  changes: Record<PeriodId, PeriodFact | null> | undefined,
  period: string | undefined,
): NavDot[] {
  const from = changes?.[(period as PeriodId) || "y1"]?.fromIso;
  return from ? nav.filter((p) => p.d >= from) : nav;
}

export function growthArt(g: GEnv): void {
  const inner = panel(g);
  const [a, b] = split(inner, 0.4, 0.42);
  heroFigure(g, a, isWide(inner) ? "left" : "center");
  const fund = g.data.fund;
  navChart(g, b, fund ? since(fund.nav, fund.changes, g.v.period) : []);
}

/** One İRF pay as a ticket with a tear-off stub. */
export function shareArt(g: GEnv): void {
  const { ctx, r, v, style } = g;
  const W = 860;
  const H = 420;
  const NX = 596; // perforation
  const NR = 26;
  const RAD = 40;
  // Only a properly tall rect (the 16:9 column) gets the three-ticket fan;
  // anything squarer keeps one large ticket.
  const tall = !isWide(r, 1.15);
  const tw = Math.min(r.w * 0.93, r.h * (tall ? 0.46 : 0.8) * (W / H));
  const k = tw / W;
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;

  const dark = style === "dark";
  const face = dark ? ["#1a2520", "#101713"] : ["#ffffff", style === "bold" ? "#f0fdf4" : "#f2fbf5"];
  const ink = dark ? "#f3f7f4" : "#111111";
  const a = (alpha: number) => withAlpha(ink, alpha);
  const green = dark ? HOUSE.irf.bright : HOUSE.irf.solid;

  const ticketPath = () => {
    ctx.beginPath();
    ctx.moveTo(RAD, 0);
    ctx.lineTo(NX - NR, 0);
    ctx.arc(NX, 0, NR, Math.PI, 0, true);
    ctx.lineTo(W - RAD, 0);
    ctx.arcTo(W, 0, W, RAD, RAD);
    ctx.lineTo(W, H - RAD);
    ctx.arcTo(W, H, W - RAD, H, RAD);
    ctx.lineTo(NX + NR, H);
    ctx.arc(NX, H, NR, 0, Math.PI, true);
    ctx.lineTo(RAD, H);
    ctx.arcTo(0, H, 0, H - RAD, RAD);
    ctx.lineTo(0, RAD);
    ctx.arcTo(0, 0, RAD, 0, RAD);
    ctx.closePath();
  };

  const ticket = (dx: number, dy: number, deg: number, ghost: boolean) => {
    ctx.save();
    ctx.translate(cx + dx * k, cy + dy * k);
    ctx.rotate((deg * Math.PI) / 180);
    ctx.scale(k, k);
    ctx.translate(-W / 2, -H / 2);
    if (ghost) ctx.globalAlpha = dark ? 0.6 : 0.62;

    // The face is opaque, so an ordinary canvas shadow is safe here.
    ctx.save();
    ctx.shadowColor = dark ? "rgba(0,0,0,0.55)" : style === "bold" ? "rgba(3,38,17,0.34)" : "rgba(21,92,48,0.22)";
    ctx.shadowBlur = (ghost ? 30 : 60) * scaleOf(ctx);
    ctx.shadowOffsetY = (ghost ? 12 : 28) * scaleOf(ctx);
    ticketPath();
    ctx.fillStyle = linear(ctx, 0, 0, W, H, face);
    ctx.fill();
    ctx.restore();
    ticketPath();
    ctx.strokeStyle = dark ? "rgba(255,255,255,0.14)" : withAlpha(HOUSE.irf.solid, 0.26);
    ctx.lineWidth = 2;
    ctx.stroke();
    if (ghost) {
      ctx.restore();
      return;
    }

    ctx.strokeStyle = a(0.2);
    ctx.lineWidth = 3;
    ctx.setLineDash([3, 13]);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(NX, NR + 16);
    ctx.lineTo(NX, H - NR - 16);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineCap = "butt";

    const PAD = 50;
    line(ctx, "İSMAYIL RİFAH FONDU", PAD, 78, {
      weight: 700,
      size: 17,
      color: a(0.5),
      track: 0.2,
    });
    const label = upperAz((v.figureLabel ?? "").trim());
    if (label) {
      line(ctx, label, PAD, 138, {
        weight: 700,
        size: 20,
        color: green,
        track: 0.14,
        maxW: NX - PAD * 2,
      });
    }
    const raw = (v.figure ?? "").trim() || "—";
    const m = raw.match(/^(.*\S)\s*₼$/);
    const main = m ? m[1] : raw;
    const room = NX - PAD * 2 - (m ? 76 : 0);
    const num = line(ctx, main, PAD, 280, {
      weight: 900,
      size: 150,
      color: linear(ctx, PAD, 170, PAD + room, 280, dark ? ["#d1fae5", "#34d399"] : ["#15803d", "#22c55e"]),
      track: -0.055,
      maxW: room,
    });
    if (m) {
      line(ctx, "₼", PAD + num.width + 14, 280, { weight: 700, size: num.size * 0.5, color: a(0.45) });
    }
    const caption = (v.caption ?? "").trim();
    if (caption) {
      line(ctx, caption, PAD, 346, { weight: 500, size: 23, color: a(0.55), maxW: NX - PAD * 2 });
    }

    const sx = (NX + W) / 2;
    drawMark(
      ctx,
      sx,
      176,
      148,
      dark ? "#22c55e" : HOUSE.irf.a,
      dark ? "#6ee7b7" : HOUSE.irf.b,
    );
    line(ctx, "PAY BAZARI", sx, 306, {
      weight: 700,
      size: 17,
      color: a(0.5),
      align: "center",
      track: 0.2,
    });
    pill(ctx, "AL · SAT", sx, 326, {
      h: 40,
      size: 17,
      weight: 700,
      fill: withAlpha(green, dark ? 0.18 : 0.12),
      color: green,
      align: "center",
      track: 0.12,
    });
    ctx.restore();
  };

  if (tall) {
    ticket(34, -H * 0.86, 6, true);
    ticket(-30, H * 0.86, -8, true);
    ticket(0, 0, -3, false);
  } else {
    ticket(40, 22, 5, true);
    ticket(0, 0, -4, false);
  }
}

const sliceColor = (name: string): string =>
  name === OTHER_SECTOR ? "#94a3b8" : sectorColor(name);

/** At most `max` slices: the smallest named ones join "Digər". */
function foldSlices(slices: SectorSlice[], max: number): SectorSlice[] {
  if (slices.length <= max) return slices;
  const kept = slices.filter((s) => s.name !== OTHER_SECTOR).slice(0, max - 1);
  const rest = 1 - kept.reduce((sum, s) => sum + s.pct, 0);
  return [...kept, { name: OTHER_SECTOR, pct: Math.max(0, rest) }];
}

/** Sector weights as a ring with its legend. */
export function mixArt(g: GEnv): void {
  const inner = panel(g);
  const { ctx, pal, data } = g;
  const all = data.fund?.sectors ?? [];
  if (all.length === 0) {
    emptyNote(g, inner, "Portfel məlumatı əlçatan deyil");
    return;
  }
  const [a, b] = split(inner, 0.42, 0.52);
  // Only as many rows as stay readable; the ring shows the same slices.
  const slices = foldSlices(all, Math.max(3, Math.floor(b.h / 50)));

  const R = (Math.min(a.w, a.h) / 2) * 0.98;
  const lw = R * 0.32;
  const rr = R - lw / 2;
  const cx = a.x + a.w / 2;
  const cy = a.y + a.h / 2;
  const GAP = slices.length > 1 ? 0.04 : 0;
  let angle = -Math.PI / 2;
  ctx.lineCap = "butt";
  ctx.lineWidth = lw;
  for (const s of slices) {
    const sweep = s.pct * Math.PI * 2;
    const pad = Math.min(GAP / 2, sweep * 0.25);
    ctx.beginPath();
    ctx.arc(cx, cy, rr, angle + pad, angle + sweep - pad);
    ctx.strokeStyle = sliceColor(s.name);
    ctx.stroke();
    angle += sweep;
  }
  const countText = String(data.fund?.holdingCount ?? 0);
  line(ctx, countText, cx, cy + R * 0.1, {
    weight: 900,
    size: R * 0.56,
    color: pal.cardInk,
    align: "center",
    track: -0.05,
    maxW: (R - lw) * 1.5,
  });
  line(ctx, "AKTİV", cx, cy + R * 0.36, {
    weight: 700,
    size: clamp(R * 0.13, 13, 24),
    color: pal.cardMuted,
    align: "center",
    track: 0.18,
  });

  const n = slices.length;
  const rowH = Math.min(b.h / n, 82);
  const size = clamp(rowH * 0.46, 22, 31);
  let y = b.y + (b.h - rowH * n) / 2;
  slices.forEach((s, i) => {
    const base = y + rowH / 2 + size * 0.36;
    ctx.beginPath();
    ctx.arc(b.x + size * 0.36, y + rowH / 2, size * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = sliceColor(s.name);
    ctx.fill();
    const pct = line(ctx, ratePct(s.pct * 100, 1), b.x + b.w, base, {
      weight: 800,
      size,
      color: pal.cardInk,
      align: "right",
      track: -0.02,
    });
    line(ctx, s.name, b.x + size * 1.15, base, {
      weight: 600,
      size,
      color: pal.cardBody,
      maxW: b.w - size * 1.15 - pct.width - size * 0.6,
    });
    if (i < n - 1) {
      ctx.fillStyle = pal.line;
      ctx.fillRect(b.x, y + rowH - 1, b.w, 2);
    }
    y += rowH;
  });
}

// ── Both houses ──────────────────────────────────────────────────────────

const BANK_WORDS = /depozit|kredit|istiqraz|bank|kupon|faiz/;
// "İstiqraz" starts with a dotted capital İ, which /i does not fold to "i".
const lowerAz = (s: string): string =>
  s.replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase();

/**
 * The two houses as one mark — the fund's green on the vertical arms, the
 * bank's blue on the horizontal — with the products orbiting it.
 */
export function manifestArt(g: GEnv): void {
  const { ctx, r, pal, v, style } = g;
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const size = Math.min(r.w * 0.46, r.h * 0.62);
  const wide = r.w > r.h;

  glow(ctx, cx, cy, size * 1.05, pal.glowA);
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 2;
  for (const f of [0.82, 1.14]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, size * f * (wide ? 1.32 : 0.98), size * f * (wide ? 0.8 : 1.02), 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (style === "bold") {
    drawMark(ctx, cx, cy, size, "#ffffff", "rgba(255,255,255,0.72)");
  } else if (style === "dark") {
    drawMark(ctx, cx, cy, size, "#22c55e", "#6ee7b7", "#3b6fe6", "#9cc0ff");
  } else {
    drawMark(ctx, cx, cy, size, HOUSE.irf.a, HOUSE.irf.b, HOUSE.bank.a, HOUSE.bank.b);
  }

  const chips = (v.chips ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6);
  const n = chips.length;
  if (n === 0) return;
  const h = clamp(size * 0.17, 58, 76);
  const fontSize = h * 0.42;
  const rx = Math.min(r.w / 2 - h * 1.7, size * (wide ? 1.3 : 0.86));
  const ry = Math.min(r.h / 2 - h * 0.62, size * (wide ? 0.68 : 0.92));
  chips.forEach((chip, i) => {
    const angle = -Math.PI / 2 + Math.PI / n + (i * Math.PI * 2) / n;
    const px = cx + Math.cos(angle) * rx;
    const py = cy + Math.sin(angle) * ry - h / 2;
    const padX = h * 0.42;
    const w = em(ctx, chip, 600) * fontSize + padX * 2 + h * 0.5;
    const x = clamp(px - w / 2, r.x, r.x + r.w - w);
    const isBank = BANK_WORDS.test(lowerAz(chip));
    castShadow(ctx, { x, y: py, w, h }, h / 2, pal.cardShadow, 26, 12);
    pill(ctx, chip, x, py, {
      h,
      size: fontSize,
      fill: pal.dark ? withAlpha(pal.bg[1], 0.92) : "rgba(255,255,255,0.96)",
      stroke: pal.cardBorder,
      color: pal.ink,
      dot:
        style === "bold"
          ? "#ffffff"
          : isBank
            ? (pal.dark ? HOUSE.bank.bright : HOUSE.bank.solid)
            : (pal.dark ? HOUSE.irf.bright : HOUSE.irf.solid),
    });
  });
}

/** Three numbered reasons: rows in a tall rect, columns in a wide strip. */
export function reasonsArt(g: GEnv): void {
  const { ctx, pal, v } = g;
  const items = [v.item1, v.item2, v.item3]
    .map((raw) => {
      const [title, ...rest] = (raw ?? "").split("|");
      return { title: title.trim(), detail: rest.join("|").trim() };
    })
    .filter((it) => it.title);
  const n = items.length;
  if (n === 0) return;
  // Three rows only need so much height: in a taller rect the card shrinks
  // to its content and sits centred, rather than ending in empty glass.
  const ROW_MAX = 210;
  const cap = n * ROW_MAX + 120;
  const inner = panel(
    g,
    g.r.h > cap ? { ...g.r, y: g.r.y + (g.r.h - cap) / 2, h: cap } : g.r,
  );
  const columns = inner.w / inner.h > 2.3;

  const drawItem = (it: (typeof items)[number], i: number, box: Rect, stacked: boolean) => {
    const d = stacked ? clamp(box.h * 0.3, 40, 64) : clamp(box.h * 0.46, 44, 86);
    const bx = box.x + d / 2;
    const by = stacked ? box.y + d / 2 : box.y + box.h / 2;
    ctx.beginPath();
    ctx.arc(bx, by, d / 2, 0, Math.PI * 2);
    ctx.fillStyle = pal.soft;
    ctx.fill();
    ctx.strokeStyle = withAlpha(pal.accent, 0.4);
    ctx.lineWidth = 2;
    ctx.stroke();
    line(ctx, String(i + 1), bx, by + d * 0.17, {
      weight: 800,
      size: d * 0.46,
      color: pal.accent,
      align: "center",
    });

    const tx = stacked ? box.x : box.x + d + clamp(d * 0.42, 18, 34);
    const tw = box.x + box.w - tx;
    const ty0 = stacked ? box.y + d + 16 : box.y;
    const th = box.y + box.h - ty0;
    const titleMax = stacked ? clamp(th * 0.26, 26, 36) : clamp(box.h * 0.34, 28, 46);
    const title = layoutRich(ctx, it.title, {
      weight: 700,
      track: -0.015,
      maxW: tw,
      maxH: th * (it.detail ? 0.56 : 1),
      maxSize: titleMax,
      minSize: titleMax * 0.66,
      lineHeight: 1.16,
      maxLines: 2,
    });
    const detail = it.detail
      ? layoutRich(ctx, it.detail, {
          weight: 500,
          track: 0,
          maxW: tw,
          maxH: Math.max(20, th - title.height - 8),
          maxSize: titleMax * 0.74,
          minSize: titleMax * 0.62,
          lineHeight: 1.3,
          maxLines: stacked ? 3 : 2,
        })
      : null;
    const blockH = title.height + (detail ? detail.height + 8 : 0);
    const ty = stacked ? ty0 : box.y + (box.h - blockH) / 2;
    paintRich(ctx, title, tx, ty, {
      weight: 700,
      track: -0.015,
      lineHeight: 1.16,
      color: pal.cardInk,
      accent: pal.accent,
    });
    if (detail) {
      paintRich(ctx, detail, tx, ty + title.height + 8, {
        weight: 500,
        track: 0,
        lineHeight: 1.3,
        color: pal.cardBody,
        accent: pal.accent,
      });
    }
  };

  if (columns) {
    const gap = clamp(inner.w * 0.035, 20, 44);
    const colW = (inner.w - gap * (n - 1)) / n;
    items.forEach((it, i) => {
      const x = inner.x + i * (colW + gap);
      if (i > 0) {
        ctx.fillStyle = pal.line;
        ctx.fillRect(x - gap / 2 - 1, inner.y, 2, inner.h);
      }
      drawItem(it, i, { x, y: inner.y, w: colW, h: inner.h }, true);
    });
  } else {
    const rowH = Math.min(inner.h / n, ROW_MAX);
    const y0 = inner.y + (inner.h - rowH * n) / 2;
    items.forEach((it, i) => {
      const y = y0 + i * rowH;
      if (i > 0) {
        ctx.fillStyle = pal.line;
        ctx.fillRect(inner.x, y - 1, inner.w, 2);
      }
      drawItem(it, i, inset({ x: inner.x, y, w: inner.w, h: rowH }, 0, rowH * 0.12), false);
    });
  }
}

const AZ_WEEKDAYS = [
  "Bazar", "Bazar ertəsi", "Çərşənbə axşamı", "Çərşənbə",
  "Cümə axşamı", "Cümə", "Şənbə",
];

/** The announcement as a push notification — on a lock screen when the
 *  rect is tall enough for a phone, as a stack of bubbles when not. */
export function newsArt(g: GEnv): void {
  const { ctx, r, pal, v, brand, style, data } = g;
  const paperDark = style === "dark";
  const bubbleFill = paperDark ? "rgba(38,44,41,0.94)" : "rgba(255,255,255,0.96)";
  const ink = paperDark ? "#f3f7f4" : "#111111";
  const a = (alpha: number) => withAlpha(ink, alpha);
  const house = HOUSE[brand];
  const BW = 760;
  const BH = 204;

  // One notification in a 760×204 design box.
  const bubble = (shadow: string) => {
    const box: Rect = { x: 0, y: 0, w: BW, h: BH };
    castShadow(ctx, box, 44, shadow, 50, 22);
    fillRR(ctx, box, 44, bubbleFill);
    const icon: Rect = { x: 30, y: 32, w: 78, h: 78 };
    fillRR(ctx, icon, 20, paperDark ? "rgba(255,255,255,0.10)" : withAlpha(house.solid, 0.1));
    drawMark(
      ctx,
      icon.x + 39,
      icon.y + 39,
      52,
      paperDark ? house.solid : house.a,
      paperDark ? house.bright : house.b,
    );
    line(ctx, upperAz(brand === "bank" ? "İsmayılBank" : "İRF"), 132, 60, {
      weight: 700,
      size: 19,
      color: a(0.5),
      track: 0.1,
    });
    line(ctx, "indi", BW - 34, 60, { weight: 500, size: 20, color: a(0.45), align: "right" });
    line(ctx, (v.noteTitle ?? "").trim() || "Elan", 132, 104, {
      weight: 700,
      size: 31,
      color: ink,
      track: -0.015,
      maxW: BW - 132 - 34,
    });
    const body = layoutRich(ctx, (v.noteBody ?? "").trim(), {
      weight: 500,
      track: 0,
      maxW: BW - 132 - 34,
      maxH: 72,
      maxSize: 26,
      minSize: 21,
      lineHeight: 1.3,
      maxLines: 2,
    });
    paintRich(ctx, body, 132, 116, {
      weight: 500,
      track: 0,
      lineHeight: 1.3,
      color: a(0.66),
      accent: a(0.9),
    });
  };

  // An older notification, as blank bars — decoration, not a claim.
  const ghost = (alpha: number) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    fillRR(ctx, { x: 0, y: 0, w: BW, h: BH }, 44, bubbleFill);
    fillRR(ctx, { x: 30, y: 32, w: 78, h: 78 }, 20, a(0.1));
    fillRR(ctx, { x: 132, y: 44, w: 190, h: 18 }, 9, a(0.14));
    fillRR(ctx, { x: 132, y: 84, w: 420, h: 24 }, 12, a(0.16));
    fillRR(ctx, { x: 132, y: 128, w: 320, h: 20 }, 10, a(0.1));
    ctx.restore();
  };

  if (isWide(r)) {
    const bw = Math.min(r.w * 0.96, r.h * 0.62 * (BW / BH));
    const k = bw / BW;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const layers: [number, number, number][] = [
      [0.86, -BH * 0.62, 0.3],
      [0.93, -BH * 0.33, 0.55],
    ];
    for (const [s, dy, alpha] of layers) {
      ctx.save();
      ctx.translate(cx, cy + (dy + BH * 0.22) * k);
      ctx.scale(k * s, k * s);
      ctx.translate(-BW / 2, -BH / 2);
      ghost(alpha);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(cx, cy + BH * 0.22 * k);
    ctx.scale(k, k);
    ctx.translate(-BW / 2, -BH / 2);
    bubble(pal.cardShadow);
    ctx.restore();
    return;
  }

  // Lock screen: 480×860 design, scaled to the rect. At that size a
  // notification inside the phone would be too small to read, so the
  // screen holds only blank older ones and the real one pops out in front.
  const PW = 480;
  const PH = 860;
  const k = Math.min((r.w * 0.82) / PW, (r.h * 0.98) / PH);
  const phoneTop = r.y + (r.h - PH * k) / 2;
  const SLOT_Y = 300;
  const nk = (PW - 56) / BW;
  ctx.save();
  ctx.translate(r.x + r.w / 2 - (PW * k) / 2, phoneTop);
  ctx.scale(k, k);
  const body: Rect = { x: 0, y: 0, w: PW, h: PH };
  castShadow(ctx, body, 74, pal.dark ? "rgba(0,0,0,0.55)" : "rgba(15,23,42,0.30)", 70, 34);
  fillRR(ctx, body, 74, "#0d0f12");
  strokeRR(ctx, body, 74, "rgba(255,255,255,0.16)", 3);
  const screen: Rect = { x: 13, y: 13, w: PW - 26, h: PH - 26 };
  ctx.save();
  rrPath(ctx, screen.x, screen.y, screen.w, screen.h, 62);
  ctx.clip();
  ctx.fillStyle = linear(
    ctx,
    0,
    0,
    PW,
    PH,
    brand === "bank" ? ["#132862", "#2b55c4", "#6ea0ff"] : ["#0b4f27", "#16a34a", "#4ade80"],
  );
  ctx.fillRect(0, 0, PW, PH);
  glow(ctx, PW * 0.85, PH * 0.12, 360, "rgba(255,255,255,0.22)");
  glow(ctx, PW * 0.1, PH * 0.95, 420, "rgba(0,0,0,0.30)");
  ctx.restore();
  fillRR(ctx, { x: PW / 2 - 62, y: 30, w: 124, h: 36 }, 18, "#0d0f12");

  const [yy, mm, dd] = data.asOfIso.split("-").map(Number);
  const weekday = AZ_WEEKDAYS[new Date(Date.UTC(yy, (mm || 1) - 1, dd || 1)).getUTCDay()];
  line(ctx, `${weekday}, ${azDate(data.asOfIso).replace(/\s\d{4}$/, "")}`, PW / 2, 126, {
    weight: 600,
    size: 23,
    color: "rgba(255,255,255,0.88)",
    align: "center",
    maxW: PW - 80,
  });
  line(ctx, "09:41", PW / 2, 236, {
    weight: 700,
    size: 112,
    color: "#ffffff",
    align: "center",
    track: -0.04,
  });

  ctx.save();
  ctx.translate(28, SLOT_Y);
  ctx.scale(nk, nk);
  ghost(0.5);
  ctx.translate(0, BH + 18);
  ghost(0.4);
  ctx.translate(0, BH + 18);
  ghost(0.26);
  ctx.restore();
  fillRR(ctx, { x: PW / 2 - 70, y: PH - 34, w: 140, h: 6 }, 3, "rgba(255,255,255,0.7)");
  ctx.restore();

  const bw = Math.min(r.w * 0.96, 900);
  const bk = bw / BW;
  const slotMid = phoneTop + (SLOT_Y + (BH * nk) / 2) * k;
  ctx.save();
  ctx.translate(r.x + r.w / 2 - bw / 2, slotMid - (BH * bk) / 2);
  ctx.scale(bk, bk);
  bubble(pal.dark ? "rgba(0,0,0,0.55)" : "rgba(15,23,42,0.30)");
  ctx.restore();
}

// ── Aktivlər (the ETFs İsmayılBank buys for holders) ─────────────────────

/** Each asset's own colour pair, deep → bright, for its emblem. */
const ASSET_TONE: Record<AssetKey, [string, string]> = {
  gold: ["#b7791f", "#f6c344"],
  btc: ["#d9730d", "#f7a440"],
  sp500: ["#1d3d92", "#4f83f1"],
  silver: ["#6b7280", "#d1d5db"],
};

/** A round coin with the asset's mark on it, centred on (cx, cy). */
export function assetEmblem(ctx: Ctx, key: AssetKey, cx: number, cy: number, d: number): void {
  const [deep, bright] = ASSET_TONE[key];
  const r = d / 2;
  ctx.save();
  ctx.shadowColor = withAlpha(deep, 0.45);
  ctx.shadowBlur = d * 0.28 * scaleOf(ctx);
  ctx.shadowOffsetY = d * 0.08 * scaleOf(ctx);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = linear(ctx, cx - r, cy - r, cx + r, cy + r, [bright, deep]);
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.84, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = Math.max(2, d * 0.03);
  ctx.stroke();

  const u = d / 100;
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#ffffff";
  if (key === "btc") {
    line(ctx, "₿", cx, cy + d * 0.19, { weight: 800, size: d * 0.54, color: "#ffffff", align: "center" });
  } else if (key === "sp500") {
    ctx.lineWidth = 7 * u;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(cx - 26 * u, cy + 14 * u);
    ctx.lineTo(cx - 8 * u, cy - 4 * u);
    ctx.lineTo(cx + 4 * u, cy + 8 * u);
    ctx.lineTo(cx + 26 * u, cy - 14 * u);
    ctx.moveTo(cx + 12 * u, cy - 14 * u);
    ctx.lineTo(cx + 26 * u, cy - 14 * u);
    ctx.lineTo(cx + 26 * u, cy);
    ctx.stroke();
    ctx.lineCap = "butt";
  } else {
    // Bullion: three stacked bars (the site's mark, components/MetalMark).
    ctx.lineWidth = 5.4 * u;
    ctx.lineJoin = "round";
    const bar = (x0: number, x1: number, x2: number, x3: number, y0: number, y1: number) => {
      ctx.beginPath();
      ctx.moveTo(cx + x0 * u, cy + y0 * u);
      ctx.lineTo(cx + x1 * u, cy + y0 * u);
      ctx.lineTo(cx + x3 * u, cy + y1 * u);
      ctx.lineTo(cx + x2 * u, cy + y1 * u);
      ctx.closePath();
      ctx.stroke();
    };
    bar(-6.6, 6.6, -11.1, 11.1, -19.5, -4.5);
    bar(-22.2, -9, -26.7, -4.5, 1.5, 16.5);
    bar(9, 22.2, 4.5, 26.7, 1.5, 16.5);
  }
  ctx.lineWidth = 1;
}

const ASSET_PERIODS: PeriodId[] = ["y1", "ytd", "m3", "m1"];

/** The period an asset poster measures over: y1 when the history reaches. */
export function assetPeriod(a: AssetFact): PeriodId {
  return ASSET_PERIODS.find((p) => a.changes[p] != null) ?? "y1";
}

/** One asset: its coin, its headline figure, its price line. */
function singleAsset(g: GEnv, a: AssetFact): void {
  const inner = panel(g);
  const [top, chart] = split(inner, 0.42, 0.42);
  heroFigure(g, top, isWide(inner) ? "left" : "center");
  // The coin gets its own column beside the line (or a band above it), so
  // it never sits on the curve.
  const d = clamp(Math.min(chart.w, chart.h) * 0.36, 56, 150);
  const gap = d * 0.3;
  if (chart.w > chart.h * 1.3) {
    assetEmblem(g.ctx, a.key, chart.x + d / 2, chart.y + chart.h / 2 - d * 0.15, d);
    navChart(g, { ...chart, x: chart.x + d + gap, w: chart.w - d - gap }, since(a.nav, a.changes, "y1"));
  } else {
    assetEmblem(g.ctx, a.key, chart.x + d / 2, chart.y + d / 2, d);
    navChart(g, { ...chart, y: chart.y + d + gap * 0.5, h: chart.h - d - gap * 0.5 }, since(a.nav, a.changes, "y1"));
  }
}

/** Every asset at once: a tile each with its coin, change and line. */
function assetGrid(g: GEnv, assets: AssetFact[]): void {
  const inner = panel(g);
  const { ctx, pal } = g;
  if (assets.length === 0) {
    emptyNote(g, inner, "Qiymətlər əlçatan deyil");
    return;
  }
  const n = assets.length;
  const cols = inner.w / inner.h > 2.2 ? n : n > 1 ? 2 : 1;
  const rows = Math.ceil(n / cols);
  const gap = clamp(Math.min(inner.w, inner.h) * 0.05, 14, 30);
  const tw = (inner.w - gap * (cols - 1)) / cols;
  const th = (inner.h - gap * (rows - 1)) / rows;
  assets.forEach((a, i) => {
    const t: Rect = {
      x: inner.x + (i % cols) * (tw + gap),
      y: inner.y + Math.floor(i / cols) * (th + gap),
      w: tw,
      h: th,
    };
    fillRR(ctx, t, Math.min(t.w, t.h) * 0.14, pal.soft);
    const pad = clamp(Math.min(t.w, t.h) * 0.1, 14, 30);
    const c = inset(t, pad);
    const d = clamp(Math.min(c.w, c.h) * 0.32, 40, 92);
    assetEmblem(ctx, a.key, c.x + d / 2, c.y + d / 2, d);
    const nameSize = clamp(d * 0.36, 18, 32);
    line(ctx, a.label, c.x + d + nameSize * 0.6, c.y + d * 0.42, {
      weight: 700, size: nameSize, color: pal.cardInk, maxW: c.w - d - nameSize * 0.6,
    });
    line(ctx, a.symbol, c.x + d + nameSize * 0.6, c.y + d * 0.42 + nameSize * 1.2, {
      weight: 600, size: nameSize * 0.7, color: pal.cardMuted, track: 0.08,
    });
    // The tile leads with the price; a rise over the period rides beside it.
    const period = assetPeriod(a);
    const ch = a.changes[period];
    const pctSize = clamp(Math.min(c.w * 0.17, c.h * 0.19), 24, 58);
    const pctY = c.y + d + pctSize * 1.05;
    line(ctx, azn(a.priceUsd * USD_TO_AZN), c.x, pctY, {
      weight: 900, size: pctSize, color: pal.cardInk, track: -0.04, maxW: c.w * 0.66,
    });
    if (ch && ch.pct > 0) {
      line(ctx, `${signedPct(ch.pct)} · ${PERIOD_SHORT[period]}`, c.x + c.w, pctY, {
        weight: 700, size: nameSize * 0.72, color: pal.accent, align: "right", maxW: c.w * 0.32,
      });
    }
    // Mini line under the figure.
    const pts = since(a.nav, a.changes, period);
    const sp: Rect = { x: c.x, y: pctY + pctSize * 0.35, w: c.w, h: c.y + c.h - (pctY + pctSize * 0.35) };
    if (pts.length > 1 && sp.h > 16) {
      const ps = pts.map((p) => p.p);
      const lo = Math.min(...ps);
      const span = Math.max(...ps) - lo || 1;
      ctx.beginPath();
      pts.forEach((p, j) => {
        const x = sp.x + (j / (pts.length - 1)) * sp.w;
        const y = sp.y + (1 - (p.p - lo) / span) * sp.h;
        if (j === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = ASSET_TONE[a.key][0];
      ctx.lineWidth = clamp(sp.h * 0.04, 2.5, 5);
      ctx.lineJoin = "round";
      ctx.stroke();
    }
  });
}

const PERIOD_SHORT: Record<PeriodId, string> = {
  m1: "1 ay",
  m3: "3 ay",
  ytd: "ilin əvvəlindən",
  y1: "1 il",
  all: "başlanğıcdan",
};

export function assetArt(g: GEnv): void {
  const all = g.data.assets;
  const one = all.find((a) => a.key === g.v.asset);
  if (one) singleAsset(g, one);
  else assetGrid(g, all);
}
