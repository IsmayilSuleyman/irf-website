// Text layout for the poster renderer, with no canvas in sight: widths come
// in through a measure callback, in em (multiples of the font size), so the
// same wrapping, balancing and shrink-to-fit runs under vitest.
//
// Markup: *ulduz* arasındakı söz vurğulanır — a pair of asterisks marks the
// words the poster paints in the accent colour. Enter is a hard line break.

export type Seg = { text: string; accent: boolean };
/** Segments glued without a space: "*işləsin*," is ONE word of two segments. */
export type Word = Seg[];
/** One hard-broken paragraph. */
export type Para = Word[];

export function parseRich(input: string): Para[] {
  const src = input.replace(/\r/g, "");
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
        word.push({ text: buf, accent });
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

export type FitOptions = {
  maxW: number;
  maxH: number;
  maxSize: number;
  minSize: number;
  /** Line height as a multiple of the font size. */
  lineHeight: number;
  maxLines?: number;
  balance?: boolean;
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
 * Below minSize nothing shrinks further: the overflow is cut and the last
 * surviving line ends in an ellipsis.
 */
export function fitText(
  paras: Para[],
  o: FitOptions,
  wordEm: WordMeasure,
  spaceEm: number,
): FitResult {
  const layout = (size: number) => {
    const maxEm = o.maxW / size;
    const lines: Word[][] = [];
    let widest = 0;
    for (const para of paras) {
      const wrapped = (o.balance ? balancePara : wrapPara)(para, maxEm, wordEm, spaceEm);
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
    const { lines, width } = layout(size);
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
        const last = kept[keep - 1];
        const lastWord = last[last.length - 1];
        if (lastWord && lastWord.length > 0) {
          const tail = lastWord[lastWord.length - 1];
          kept[keep - 1] = [
            ...last.slice(0, -1),
            [...lastWord.slice(0, -1), { ...tail, text: `${tail.text}…` }],
          ];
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
