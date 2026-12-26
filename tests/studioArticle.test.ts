import { describe, expect, it } from "vitest";
import { DEFAULT_TERMS } from "@/lib/bankTermsData";
import { DEFAULT_FOCUS, coverCrop, parseFocus } from "@/lib/studio/article";
import { asksForSharePrice, flowChips, pricedTickers, quoteDayNote } from "@/lib/studio/chips";
import type { Ctx } from "@/lib/studio/paint";
import { renderPoster } from "@/lib/studio/render";
import { EMPTY_SLOT, TEMPLATES, buildSpec } from "@/lib/studio/templates";
import { FORMATS, STYLES, type StudioData, type TickerFact } from "@/lib/studio/types";

// A canvas that draws nothing and measures every character as 0.55em wide —
// about what Inter averages — so the layout can run without a browser.
function fakeCtx(): Ctx {
  const gradient = { addColorStop: () => {} };
  const known: Record<string, unknown> = {
    measureText: (t: string) => ({ width: Array.from(t).length * 55 }),
    getTransform: () => ({ a: 1, b: 0 }),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
  };
  return new Proxy(known, {
    get: (target, key: string) => target[key] ?? (() => {}),
    set: () => true,
  }) as unknown as Ctx;
}

const ticker = (symbol: string, price: number | null): TickerFact => ({
  symbol,
  price,
  currency: symbol === "IRF" ? "azn" : "usd",
  dayPct: 0.01,
  logo: null,
});

// Invented news, prices and names throughout.
const DATA: StudioData = {
  asOfIso: "2026-12-26",
  host: "portal.test",
  deposit: DEFAULT_TERMS.deposit,
  credit: DEFAULT_TERMS.credit,
  bonds: [],
  fund: null,
  liquidityPct: null,
  rewardAzn: 0.1,
  assets: [],
  news: [
    {
      id: "a",
      title: "Sınaq xəbərinin başlığı",
      body: "Sınaq xəbərinin mətni. ".repeat(10),
      imageUrl: null,
      dateIso: "2026-12-20",
      tickers: "NBIS, İRF",
    },
  ],
  tickers: { IRF: ticker("IRF", 10), NBIS: ticker("NBIS", 50), YOX: ticker("YOX", null) },
};

const article = (edits: Record<string, string> = {}, data = DATA) =>
  buildSpec(data, "irf", "article", { style: "dark", motif: "mark" }, { ...EMPTY_SLOT, edits });

describe("coverCrop", () => {
  const middle = { x: 0.5, y: 0.5 };

  it("fills the frame without distorting the picture", () => {
    const crop = coverCrop(1600, 900, 1080, 1080, middle, middle);
    expect(crop.w).toBeCloseTo(900);
    expect(crop.h).toBeCloseTo(900);
    expect(crop.x).toBeCloseTo(350);
    expect(crop.y).toBe(0);
  });

  it("brings the focal point to where the frame shows best", () => {
    // The point at 70% of the width should land on the frame's middle.
    const crop = coverCrop(2000, 1000, 500, 1000, { x: 0.7, y: 0.5 }, middle);
    expect(crop.x + crop.w / 2).toBeCloseTo(1400);
  });

  it("stops at the picture's edges", () => {
    const right = coverCrop(2000, 1000, 500, 1000, { x: 1, y: 1 }, middle);
    expect(right.x + right.w).toBeCloseTo(2000);
    expect(coverCrop(2000, 1000, 500, 1000, { x: 0, y: 0 }, middle).x).toBe(0);
  });
});

describe("parseFocus", () => {
  it("reads a stored point", () => {
    expect(parseFocus("0.72,0.28")).toEqual({ x: 0.72, y: 0.28 });
    expect(parseFocus("0,1")).toEqual({ x: 0, y: 1 });
  });

  it("falls back to the default for anything else", () => {
    for (const bad of [undefined, "", "0.5", "a,b", "-1,0.5", "0.5,0.5,0.5"]) {
      expect(parseFocus(bad), String(bad)).toEqual(DEFAULT_FOCUS);
    }
  });
});

describe("ticker chips", () => {
  it("shows only the tickers with a price", () => {
    expect(pricedTickers("nbis, YOX, naməlum, İRF", DATA).map((t) => t.symbol)).toEqual([
      "NBIS",
      "IRF",
    ]);
  });

  it("says whose day the price is, unless it is the poster's own", () => {
    expect(quoteDayNote("2026-12-20", "2026-12-26")).toBe("26 dek qiyməti");
    expect(quoteDayNote("2026-12-26", "2026-12-26")).toBe("");
    expect(quoteDayNote("", "2026-12-26")).toBe("");
  });

  it("wraps like words and never outgrows the line", () => {
    const ctx = fakeCtx();
    const three = pricedTickers("NBIS, İRF", DATA);
    const one = flowChips(ctx, three, "26 dek qiyməti", 2000, 60);
    expect(one.rows).toHaveLength(1);
    expect(one.height).toBe(60);
    const narrow = flowChips(ctx, three, "26 dek qiyməti", 420, 60);
    expect(narrow.rows.length).toBeGreaterThan(1);
    expect(narrow.width).toBeLessThanOrEqual(420.5);
    // Narrower than a single chip: all of them shrink.
    const tiny = flowChips(ctx, three, "", 150, 60);
    expect(tiny.h).toBeLessThan(60);
    expect(tiny.width).toBeLessThanOrEqual(150.5);
  });

  it("takes «İRF» in the Nişan field for the share, and nothing else", () => {
    for (const typed of ["İRF", "irf", " IRF "]) {
      expect(asksForSharePrice(typed, DATA), typed).toBe(true);
    }
    for (const word of ["YENİ", "0%", "", undefined, "NBIS", "İRF YENİ"]) {
      expect(asksForSharePrice(word, DATA), String(word)).toBe(false);
    }
    const down = { ...DATA, tickers: { IRF: ticker("IRF", null) } };
    expect(asksForSharePrice("İRF", down)).toBe(false);
  });
});

describe("rendering", () => {
  it("draws every template in every size and look", () => {
    const ctx = fakeCtx();
    for (const tpl of Object.values(TEMPLATES)) {
      for (const brand of tpl.brands) {
        for (const { id: style } of STYLES) {
          for (const badge of ["", "YENİ", "İRF"]) {
            const spec = buildSpec(DATA, brand, tpl.id, { style, motif: "mark" }, {
              ...EMPTY_SLOT,
              edits: { badge },
            });
            for (const fmt of FORMATS) {
              expect(
                () => renderPoster(ctx, spec, fmt, DATA, null),
                `${tpl.id}/${brand}/${style}/${fmt.id}/${badge}`,
              ).not.toThrow();
            }
          }
        }
      }
    }
  });

  it("fits a news item of the usual length into every size", () => {
    for (const fmt of FORMATS) {
      expect(renderPoster(fakeCtx(), article(), fmt, DATA, null).clipped, fmt.id).toBe(false);
    }
  });

  it("reports a text that is too long for the size", () => {
    const long = article({ sub: "Uzun mətn, çox uzun mətn. ".repeat(200) });
    for (const fmt of FORMATS) {
      expect(renderPoster(fakeCtx(), long, fmt, DATA, null).clipped, fmt.id).toBe(true);
    }
  });
});
