import { describe, expect, it } from "vitest";
import {
  balancePara,
  fitText,
  glyphs,
  parseRich,
  plainText,
  splitLongWords,
  wrapPara,
  type Word,
} from "@/lib/studio/text";

// A monospace ruler: every glyph is 1em wide and so is a space, which
// makes the expected line breaks countable by hand.
const wordEm = (w: Word) => w.reduce((s, seg) => s + Array.from(seg.text).length, 0);
const SPACE = 1;
const flat = (line: Word[]) => line.map((w) => w.map((s) => s.text).join("")).join(" ");
const para = (text: string) => parseRich(text)[0];

describe("parseRich", () => {
  it("marks the starred word and glues the punctuation after it", () => {
    const [words] = parseRich("Pulun *işləsin*, sən dincəl.");
    expect(words).toHaveLength(4);
    expect(words[0]).toEqual([{ text: "Pulun", accent: false }]);
    expect(words[1]).toEqual([
      { text: "işləsin", accent: true },
      { text: ",", accent: false },
    ]);
    expect(words[3]).toEqual([{ text: "dincəl.", accent: false }]);
  });

  it("keeps an accent running across several words", () => {
    const [words] = parseRich("yumurtalar *bir səbətdə* deyil");
    expect(words.map((w) => w[0].accent)).toEqual([false, true, true, false]);
  });

  it("ignores a lone asterisk that is still being typed", () => {
    const [words] = parseRich("Pulun *işləsin, sən dincəl.");
    expect(words.flat().every((seg) => !seg.accent)).toBe(true);
    expect(flat(words)).toBe("Pulun işləsin, sən dincəl.");
  });

  it("uses the complete pairs when the count is odd", () => {
    const [words] = parseRich("*bir* iki *üç");
    expect(words.map((w) => w[0].accent)).toEqual([true, false, false]);
    expect(flat(words)).toBe("bir iki üç");
  });

  it("leaves a list bullet as it is", () => {
    const paras = parseRich("Siyahı:\n* bir\n* *iki*");
    expect(paras.map(flat)).toEqual(["Siyahı:", "* bir", "* iki"]);
    expect(paras[2].map((w) => w[0].accent)).toEqual([false, true]);
  });

  it("breaks paragraphs on Enter and drops blank lines at the ends", () => {
    const paras = parseRich("\n\nbir\n\niki\r\n\n");
    expect(paras.map(flat)).toEqual(["bir", "", "iki"]);
  });

  it("returns nothing for empty text", () => {
    expect(parseRich("   ")).toEqual([]);
  });
});

describe("plainText", () => {
  it("strips the markup and collapses whitespace", () => {
    expect(plainText("Fonda *ortaq*\n ol.")).toBe("Fonda ortaq ol.");
  });
});

describe("glyphs", () => {
  it("counts what a reader would", () => {
    expect(glyphs("İRF₼")).toEqual(["İ", "R", "F", "₼"]);
    expect(glyphs("🇦🇿!")).toEqual(["🇦🇿", "!"]);
    expect(glyphs("👨‍👩‍👧")).toHaveLength(1);
  });
});

describe("splitLongWords", () => {
  it("cuts only the word that can't fit, keeping its colours", () => {
    const words = splitLongWords(para("ab cdefgh*ij*k"), 4, wordEm);
    expect(words.map((w) => w.map((s) => s.text).join(""))).toEqual(["ab", "cdef", "ghij", "k"]);
    expect(words[2]).toEqual([
      { text: "gh", accent: false },
      { text: "ij", accent: true },
    ]);
  });
});

describe("wrapPara", () => {
  it("fills each line greedily", () => {
    const lines = wrapPara(para("aaa bbb ccc d"), 11, wordEm, SPACE);
    expect(lines.map(flat)).toEqual(["aaa bbb ccc", "d"]);
  });

  it("puts a word wider than the measure on a line of its own", () => {
    const lines = wrapPara(para("a bbbbbbbbbb c"), 5, wordEm, SPACE);
    expect(lines.map(flat)).toEqual(["a", "bbbbbbbbbb", "c"]);
  });
});

describe("balancePara", () => {
  it("evens the lines out without adding one", () => {
    const lines = balancePara(para("aaa bbb ccc d"), 11, wordEm, SPACE);
    expect(lines.map(flat)).toEqual(["aaa bbb", "ccc d"]);
  });

  it("leaves a single line alone", () => {
    expect(balancePara(para("aaa bbb"), 20, wordEm, SPACE).map(flat)).toEqual(["aaa bbb"]);
  });
});

describe("fitText", () => {
  it("keeps the maximum size when the text already fits", () => {
    const fit = fitText(
      parseRich("aaaa bbbb"),
      { maxW: 100, maxH: 100, maxSize: 10, minSize: 4, lineHeight: 1.2 },
      wordEm,
      SPACE,
    );
    expect(fit.size).toBe(10);
    expect(fit.lines.map(flat)).toEqual(["aaaa bbbb"]);
    expect(fit.height).toBeCloseTo(12);
    expect(fit.clipped).toBe(false);
  });

  it("shrinks until both the width and the height fit", () => {
    // 40px wide, 12px tall: one line would need size ≤ 4,4 (9em across),
    // two lines fit from about 5 down (2 × 1.2 × size ≤ 12, give or take
    // the half-pixel of slack) — so it must settle on two.
    const fit = fitText(
      parseRich("aaaa bbbb"),
      { maxW: 40, maxH: 12, maxSize: 10, minSize: 2, lineHeight: 1.2 },
      wordEm,
      SPACE,
    );
    expect(fit.size).toBeLessThanOrEqual(5.21);
    expect(fit.size).toBeGreaterThan(4.5);
    expect(fit.lines.map(flat)).toEqual(["aaaa", "bbbb"]);
    expect(fit.height).toBeLessThanOrEqual(12.5);
    expect(fit.width).toBeLessThanOrEqual(40.5);
  });

  it("honours a line limit", () => {
    const fit = fitText(
      parseRich("aa bb cc dd"),
      { maxW: 20, maxH: 1000, maxSize: 10, minSize: 1, lineHeight: 1, maxLines: 2 },
      wordEm,
      SPACE,
    );
    expect(fit.lines.length).toBeLessThanOrEqual(2);
    expect(fit.clipped).toBe(false);
  });

  it("cuts the overflow with an ellipsis once the minimum size is reached", () => {
    const fit = fitText(
      parseRich("aaaa bbbb cccc dddd"),
      { maxW: 40, maxH: 10, maxSize: 10, minSize: 10, lineHeight: 1 },
      wordEm,
      SPACE,
    );
    expect(fit.size).toBe(10);
    expect(fit.clipped).toBe(true);
    // One word per line at that size, so the dots have nowhere else to go.
    expect(fit.lines.map(flat)).toEqual(["aaaa…"]);
  });

  it("makes room for the ellipsis inside the line", () => {
    const fit = fitText(
      parseRich("aa bb cc dd ee ff"),
      { maxW: 80, maxH: 10, maxSize: 10, minSize: 10, lineHeight: 1 },
      wordEm,
      SPACE,
    );
    // "aa bb cc" fills the 8em line; with the dots only two words fit.
    expect(fit.lines.map(flat)).toEqual(["aa bb…"]);
  });

  it("does not end on the blank line of a paragraph break", () => {
    const fit = fitText(
      parseRich("aa\n\nbb\n\ncc"),
      { maxW: 80, maxH: 20, maxSize: 10, minSize: 10, lineHeight: 1 },
      wordEm,
      SPACE,
    );
    expect(fit.lines.map(flat)).toEqual(["aa…"]);
  });

  it("splits a long address in running text, where a headline would shrink", () => {
    const box = { maxW: 100, maxH: 1000, maxSize: 10, minSize: 2, lineHeight: 1 };
    const text = parseRich("bax: abcdefghijklmnopqrst");
    const running = fitText(text, { ...box, splitWords: true }, wordEm, SPACE);
    expect(running.size).toBe(10);
    expect(running.lines.map(flat)).toEqual(["bax:", "abcdefghij", "klmnopqrst"]);
    const headline = fitText(text, box, wordEm, SPACE);
    expect(headline.size).toBeLessThanOrEqual(5.1);
    expect(headline.lines.map(flat)).toEqual(["bax:", "abcdefghijklmnopqrst"]);
  });

  it("lays out nothing for empty text", () => {
    const fit = fitText(
      [],
      { maxW: 40, maxH: 10, maxSize: 10, minSize: 5, lineHeight: 1 },
      wordEm,
      SPACE,
    );
    expect(fit.lines).toEqual([]);
    expect(fit.height).toBe(0);
  });
});
