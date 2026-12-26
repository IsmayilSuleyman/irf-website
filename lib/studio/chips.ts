import {
  FUND_TICKER,
  parseTickers,
  tickerMark,
  tickerMove,
  tickerName,
  tickerPrice,
} from "@/lib/newsTickers";
import { azDate } from "@/lib/studio/facts";
import { assetEmblem } from "@/lib/studio/graphics";
import { paletteFor, type Palette } from "@/lib/studio/palette";
import {
  drawMark,
  drawRun,
  em,
  fillRR,
  line,
  photoOf,
  strokeRR,
  withAlpha,
  type Ctx,
  type Rect,
} from "@/lib/studio/paint";
import type { StudioData, StyleId, TickerFact } from "@/lib/studio/types";

// Ticker chips on a poster: logo, name, price, the day's move — the news
// card's chips, drawn. They wrap like words when there are several.

/** The tickers named in a field that have a price to show. */
export const pricedTickers = (field: string | undefined, data: StudioData): TickerFact[] =>
  parseTickers(field).flatMap((s) => {
    const t = data.tickers[s];
    return t && t.price != null ? [t] : [];
  });

/** «İRF» typed as the poster's Nişan is not a word for the seal: it asks for
 *  the share's live price there. */
export const asksForSharePrice = (badge: string | undefined, data: StudioData): boolean =>
  parseTickers(badge).join() === FUND_TICKER && data.tickers[FUND_TICKER]?.price != null;

/** "26 dek qiyməti" where the poster's own date is another day's: the news
 *  card's quotes are live, a picture's are not. */
export const quoteDayNote = (posterDay: string | undefined, asOfIso: string): string =>
  !posterDay || posterDay === asOfIso
    ? ""
    : `${azDate(asOfIso, true).replace(/ \d{4}$/, "")} qiyməti`;

type Piece = { ticker: TickerFact | null; text: string; w: number };

export type ChipFlow = {
  /** Height of one chip; everything in it is sized from this. */
  h: number;
  rows: Piece[][];
  width: number;
  height: number;
};

const TEXT = 0.43;
const LOGO = 0.64;
const PAD_L = 0.2;
const PAD_R = 0.34;
const GAP = 0.24;
const NAME = 800;
const PRICE = 600;
const MOVE = 700;

/** Chip width in multiples of its height. */
function chipUnits(ctx: Ctx, t: TickerFact): number {
  const move = tickerMove(t);
  return (
    PAD_L +
    LOGO +
    GAP * 0.75 +
    TEXT * em(ctx, tickerName(t.symbol), NAME) +
    GAP +
    TEXT * em(ctx, tickerPrice(t), PRICE) +
    (move ? GAP + TEXT * em(ctx, move, MOVE) : 0) +
    PAD_R
  );
}

/** A line holding nothing but the note needs only a line of text's height. */
const rowHeight = (row: Piece[], h: number): number => (row.some((p) => p.ticker) ? h : h * 0.62);

/** Lays the chips out in lines no wider than `maxW`, `note` after the last. */
export function flowChips(
  ctx: Ctx,
  tickers: TickerFact[],
  note: string,
  maxW: number,
  chipH: number,
): ChipFlow {
  if (tickers.length === 0) return { h: chipH, rows: [], width: 0, height: 0 };
  const units = tickers.map((t) => chipUnits(ctx, t));
  // One chip too wide for the line takes them all down with it.
  const h = Math.min(chipH, maxW / Math.max(...units));
  const pieces: Piece[] = tickers.map((ticker, i) => ({ ticker, text: "", w: units[i] * h }));
  if (note) pieces.push({ ticker: null, text: note, w: TEXT * 0.92 * em(ctx, note, 600) * h });
  const rows: Piece[][] = [];
  let width = 0;
  let used = 0;
  for (const p of pieces) {
    const row = rows[rows.length - 1];
    if (row && used + GAP * h + p.w <= maxW + 0.5) {
      row.push(p);
      used += GAP * h + p.w;
    } else {
      rows.push([p]);
      used = p.w;
    }
    width = Math.max(width, used);
  }
  const height =
    rows.reduce((sum, row) => sum + rowHeight(row, h), 0) + (rows.length - 1) * GAP * h;
  return { h, rows, width, height };
}

function logoDisc(ctx: Ctx, t: TickerFact, cx: number, cy: number, d: number, style: StyleId): void {
  const mark = tickerMark(t.symbol);
  if (mark === "irf") {
    // The fund's own colours, also on a bank poster.
    const own = paletteFor("irf", style);
    drawMark(ctx, cx, cy, d * 1.02, own.markA, own.markB);
    return;
  }
  if (mark === "btc" || mark === "gold" || mark === "silver" || mark === "sp500") {
    assetEmblem(ctx, mark, cx, cy, d);
    return;
  }
  const logo = photoOf(t.logo ?? undefined);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, d / 2, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.clip();
  if (logo && typeof logo === "object") {
    ctx.drawImage(logo.image, cx - d / 2, cy - d / 2, d, d);
  } else {
    line(ctx, tickerName(t.symbol).slice(0, 1), cx, cy + d * 0.21, {
      weight: 800,
      size: d * 0.58,
      color: "#374151",
      align: "center",
    });
  }
  ctx.restore();
}

/** Paints the flow with its top-left corner at (x, y). */
export function paintChips(
  ctx: Ctx,
  flow: ChipFlow,
  x: number,
  y: number,
  pal: Palette,
  style: StyleId,
): void {
  const { h } = flow;
  const size = h * TEXT;
  // On the brand-coloured surface a green or red move would drown.
  const rise = pal.marker ? pal.ink : pal.dark ? "#6ee7b7" : "#047857";
  const fall = pal.marker ? pal.ink : pal.dark ? "#fda4af" : "#be123c";
  let top = y;
  for (const row of flow.rows) {
    let left = x;
    const middle = top + rowHeight(row, h) / 2;
    const baseline = middle + size * 0.36;
    for (const p of row) {
      if (!p.ticker) {
        ctx.fillStyle = pal.muted;
        drawRun(ctx, p.text, left, middle + size * 0.33, 600, size * 0.92);
        left += p.w + GAP * h;
        continue;
      }
      const t = p.ticker;
      const box: Rect = { x: left, y: top, w: p.w, h };
      fillRR(ctx, box, h * 0.3, pal.dark ? "rgba(255,255,255,0.12)" : "rgba(17,17,17,0.06)");
      strokeRR(ctx, box, h * 0.3, pal.line, 2);
      logoDisc(ctx, t, left + h * (PAD_L + LOGO / 2), middle, h * LOGO, style);
      let cursor = left + h * (PAD_L + LOGO + GAP * 0.75);
      ctx.fillStyle = pal.ink;
      cursor += drawRun(ctx, tickerName(t.symbol), cursor, baseline, NAME, size) + GAP * h;
      ctx.fillStyle = withAlpha(pal.ink, 0.78);
      cursor += drawRun(ctx, tickerPrice(t), cursor, baseline, PRICE, size) + GAP * h;
      const move = tickerMove(t);
      if (move) {
        ctx.fillStyle = (t.dayPct ?? 0) >= 0 ? rise : fall;
        drawRun(ctx, move, cursor, baseline, MOVE, size);
      }
      left += p.w + GAP * h;
    }
    top += rowHeight(row, h) + GAP * h;
  }
}
