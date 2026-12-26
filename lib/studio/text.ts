// Text layout for the poster renderer, with no canvas in sight: widths come
// in through a measure callback, in em (multiples of the font size), so the
// same wrapping, balancing and shrink-to-fit runs under vitest.
//
// Markup: *ulduz* arasındakı söz vurğulanır — a pair of asterisks marks the
// words the poster paints in the accent colour. Enter is a hard line break.
// An asterisk with a space on both sides is a list bullet, not markup.

export type Seg = { text: string; accent: boolean };
/** Segments glued without a space: "*işləsin*," is ONE word of two segments. */
export type Word = Seg[];
/** One hard-broken paragraph. */
export type Para = Word[];

// Emoji put together from several code points (flags, skin tones, joined
// families) and letters with a combining mark must stay in one piece.
const COMPOUND = /[\u0300-\u036f\u200d\ufe0f\u20e3]|\ud83c[\udde6-\uddff\udffb-\udfff]/;
const segmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter("az", { granularity: "grapheme" })
    : null;

/** The characters a reader would count: "₼", "İ" and "🇦🇿" are one each. */
export const glyphs = (s: string): string[] =>
  segmenter && COMPOUND.test(s)
    ? Array.from(segmenter.segment(s), (g) => g.segment)
    : Array.from(s);

/** Stands in for a bullet asterisk while the markup is parsed. */
const BULLET = "\ue000";

export function parseRich(input: string): Para[] {
  const src = input
    .replace(/\r/g, "")
    .replace(/(^|[ \t\n])\*(?=[ \t\n])/g, `$1${BULLET}`);
  // A lone asterisk is markup still being typed: with an odd count the last
  // one toggles nothing, so the rest of the headline doesn't flash accent
  // while the closing star is still on its way.
  const stars = (src.match(/\*/g) ?? []).length;
  let togglesLeft = stars - (stars % 2);

  const paras: Para[] = [];
  let accent = false;
  for (const rawLine of src.split("\n")) {
    const words: Word[] = [];
    let word: Word = [];
    let buf = "";
    const flushSeg = () => {
      if (buf) {
        word.push({ text: buf.replaceAll(BULLET, "*"), accent });
        buf = "";
      }
    };
    const flushWord = () => {
      flushSeg();
      if (word.length > 0) {
        words.push(word);
        word = [];
      }
    };
    for (const ch of rawLine) {
      if (ch === "*") {
        if (togglesLeft > 0) {
          flushSeg();
          accent = !accent;
          togglesLeft -= 1;
        }
      } else if (ch === " " || ch === "\t") {
        flushWord();
      } else {
        buf += ch;
      }
    }
    flushWord();
    paras.push(words);
  }
  // Blank lines at either end are stray Enters, not layout.
  while (paras.length > 0 && paras[0].length === 0) paras.shift();
  while (paras.length > 0 && paras[paras.length - 1].length === 0) paras.pop();
  return paras;
}

/** The text without its markup — for file names and labels. */
export function plainText(input: string): string {
  return input.replace(/\*/g, "").replace(/\s+/g, " ").trim();
}

export type WordMeasure = (word: Word) => number;

export function lineWidth(line: Word[], wordW: WordMeasure, spaceW: number): number {
  let w = 0;
  for (let i = 0; i < line.length; i++) w += wordW(line[i]) + (i > 0 ? spaceW : 0);
  return w;
}

/** Greedy wrap. A word wider than the measure sits alone on its line. */
export function wrapPara(
  words: Word[],
  maxW: number,
  wordW: WordMeasure,
  spaceW: number,
): Word[][] {
  const lines: Word[][] = [];
  let line: Word[] = [];
  let w = 0;
  for (const word of words) {
    const ww = wordW(word);
    if (line.length > 0 && w + spaceW + ww > maxW + 1e-6) {
      lines.push(line);
      line = [word];
      w = ww;
    } else {
      w = line.length > 0 ? w + spaceW + ww : ww;
      line.push(word);
    }
  }
  lines.push(line);
  return lines;
}

/**
 * Same line count as the greedy wrap, but with the narrowest measure that
 * still achieves it — so a headline breaks into lines of similar length
 * instead of leaving one orphan word at the end.
 */
export function balancePara(
  words: Word[],
  maxW: number,
  wordW: WordMeasure,
  spaceW: number,
): Word[][] {
  const greedy = wrapPara(words, maxW, wordW, spaceW);
  if (greedy.length < 2) return greedy;
  let lo = 0;
  for (const word of words) lo = Math.max(lo, wordW(word));
  let hi = maxW;
  if (lo >= hi) return greedy;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (wrapPara(words, mid, wordW, spaceW).length <= greedy.length) hi = mid;
    else lo = mid;
  }
  return wrapPara(words, hi, wordW, spaceW);
}

/**
 * Cuts every word wider than the measure into pieces that fit it — a web
 * address or a run-on string, which no line break can help.
 */
export function splitLongWords(words: Word[], maxW: number, wordW: WordMeasure): Word[] {
  const out: Word[] = [];
  for (const word of words) {
    if (wordW(word) <= maxW + 1e-6) {
      out.push(word);
      continue;
    }
    let piece: Word = [];
    for (const seg of word) {
      for (const ch of glyphs(seg.text)) {
        const last = piece[piece.length - 1];
        const longer: Word =
          last && last.accent === seg.accent
            ? [...piece.slice(0, -1), { ...last, text: last.text + ch }]
            : [...piece, { text: ch, accent: seg.accent }];
        if (piece.length > 0 && wordW(longer) > maxW) {
          out.push(piece);
          piece = [{ text: ch, accent: seg.accent }];
        } else {
          piece = longer;
        }
      }
    }
    if (piece.length > 0) out.push(piece);
  }
  return out;
}

export type FitOptions = {
  maxW: number;
  maxH: number;
  maxSize: number;
  minSize: number;
  /** Line height as a multiple of the font size. */
  lineHeight: number;
  maxLines?: number;
  balance?: boolean;
  /** Running text: a word wider than the line (a web address) is split at
   *  any size. Otherwise the text shrinks for it and splits it last. */
  splitWords?: boolean;
};

export type FitResult = {
  size: number;
  lines: Word[][];
  /** Laid-out block height in px (lines × lineHeight × size). */
  height: number;
  /** Widest line in px. */
  width: number;
  /** True when the text did not fit even at minSize and lines were dropped. */
  clipped: boolean;
};

/**
 * The largest size in [minSize, maxSize] at which the text fits the box.
 * Below minSize nothing shrinks further: a word still too wide is split,
 * the overflow is cut and the last surviving line ends in an ellipsis.
 */
export function fitText(
  paras: Para[],
  o: FitOptions,
  wordEm: WordMeasure,
  spaceEm: number,
): FitResult {
  const layout = (size: number, split = o.splitWords ?? false) => {
    const maxEm = o.maxW / size;
    const lines: Word[][] = [];
    let widest = 0;
    for (const para of paras) {
      const words = split ? splitLongWords(para, maxEm, wordEm) : para;
      const wrapped = (o.balance ? balancePara : wrapPara)(words, maxEm, wordEm, spaceEm);
      for (const line of wrapped) {
        lines.push(line);
        widest = Math.max(widest, lineWidth(line, wordEm, spaceEm));
      }
    }
    return { lines, width: widest * size };
  };

  if (paras.length === 0) {
    return { size: o.maxSize, lines: [], height: 0, width: 0, clipped: false };
  }

  const minSize = Math.min(o.minSize, o.maxSize);
  let size = o.maxSize;
  for (;;) {
    let { lines, width } = layout(size);
    if (size <= minSize && width > o.maxW + 0.5) ({ lines, width } = layout(size, true));
    const height = lines.length * o.lineHeight * size;
    const fits =
      width <= o.maxW + 0.5 &&
      height <= o.maxH + 0.5 &&
      (o.maxLines == null || lines.length <= o.maxLines);
    if (fits) return { size, lines, height, width, clipped: false };
    if (size <= minSize) {
      const byHeight = Math.max(1, Math.floor((o.maxH + 0.5) / (o.lineHeight * size)));
      const keep = Math.max(1, Math.min(byHeight, o.maxLines ?? Infinity, lines.length));
      const kept = lines.slice(0, keep);
      const clipped = keep < lines.length;
      if (clipped) {
        // A cut that falls on a paragraph break leaves blank lines behind.
        while (kept.length > 1 && kept[kept.length - 1].length === 0) kept.pop();
        let words = kept[kept.length - 1];
        for (;;) {
          const lastWord = words[words.length - 1];
          if (!lastWord || lastWord.length === 0) break;
          const tail = lastWord[lastWord.length - 1];
          const ended: Word[] = [
            ...words.slice(0, -1),
            [...lastWord.slice(0, -1), { ...tail, text: `${tail.text}…` }],
          ];
          // The dots need room too: words go until the line fits with them.
          if (words.length === 1 || lineWidth(ended, wordEm, spaceEm) * size <= o.maxW + 0.5) {
            kept[kept.length - 1] = ended;
            break;
          }
          words = words.slice(0, -1);
        }
      }
      return {
        size,
        lines: kept,
        height: kept.length * o.lineHeight * size,
        width: Math.min(width, o.maxW),
        clipped,
      };
    }
    size = Math.max(minSize, size * 0.95);
  }
}
