import { describe, expect, it } from "vitest";
import { DEFAULT_TERMS } from "@/lib/bankTermsData";
import { navChanges } from "@/lib/studio/facts";
import {
  EMPTY_SLOT,
  TEMPLATES,
  buildSpec,
  firstTemplate,
  resetSlot,
  switchVariant,
  templatesFor,
} from "@/lib/studio/templates";
import type { AssetFact, NavDot, StudioData, TemplateId } from "@/lib/studio/types";

const NBSP = " ";
const LOOK = { style: "light", motif: "mark" } as const;

const NAV: NavDot[] = [
  { d: "2025-06-01", p: 10 },
  { d: "2025-11-30", p: 12 },
  { d: "2025-12-31", p: 15 },
  { d: "2026-09-01", p: 20 },
  { d: "2026-11-01", p: 32 },
  { d: "2026-12-01", p: 30 },
];

const GOLD_NAV: NavDot[] = [
  { d: "2025-11-28", p: 50 },
  { d: "2026-06-01", p: 55 },
  { d: "2026-12-01", p: 60 },
];
const asset = (key: AssetFact["key"], label: string, symbol: string, nav: NavDot[], price: number): AssetFact => ({
  key,
  label,
  symbol,
  priceUsd: price,
  nav,
  changes: navChanges(nav, price, "2026-12-01"),
});

const DATA: StudioData = {
  asOfIso: "2026-12-01",
  host: "portal.test",
  deposit: DEFAULT_TERMS.deposit,
  credit: DEFAULT_TERMS.credit,
  bonds: [
    { name: "A1", ratePct: 20, periodMonths: 1, faceAzn: 25, maturityIso: "2027-06-12" },
    { name: "B2", ratePct: 18, periodMonths: 3, faceAzn: 50, maturityIso: "2027-12-01" },
  ],
  fund: {
    unitPrice: 30,
    nav: NAV,
    changes: navChanges(NAV, 30, "2026-12-01"),
    sectors: [
      { name: "Texnologiya", pct: 0.6 },
      { name: "Maliyyə", pct: 0.4 },
    ],
    holdingCount: 9,
    sectorCount: 2,
  },
  liquidityPct: 74.6,
  rewardAzn: 0.1,
  assets: [
    asset("gold", "Qızıl", "GLDM", GOLD_NAV, 60),
    asset("btc", "Bitcoin", "IBIT", [{ d: "2025-11-28", p: 50 }, { d: "2026-12-01", p: 40 }], 40),
  ],
  news: [
    {
      id: "n2",
      title: "Yeni sınaq xəbəri",
      body: "Birinci sətir.\n\nİkinci sətir.",
      imageUrl: "https://example.test/sekil.jpg",
      dateIso: "2026-12-01",
      tickers: "BTC-USD, İRF",
    },
    {
      id: "n1",
      title: "Köhnə sınaq xəbəri",
      body: "Köhnə mətn.",
      imageUrl: null,
      dateIso: "2026-10-05",
      tickers: "",
    },
  ],
  tickers: {},
};

// The live data with everything optional missing: the Sheet is down, no
// bond series, nothing raised.
const BARE: StudioData = {
  ...DATA,
  bonds: [],
  fund: null,
  liquidityPct: null,
  assets: [],
  news: [],
};

const values = (template: TemplateId, data = DATA, brand: "irf" | "bank" = "bank") =>
  buildSpec(data, brand, template, LOOK).values;

describe("every template", () => {
  it("builds a poster with a headline for each brand it serves", () => {
    for (const tpl of Object.values(TEMPLATES)) {
      for (const brand of tpl.brands) {
        for (const data of [DATA, BARE]) {
          const spec = buildSpec(data, brand, tpl.id, LOOK);
          expect(spec.values.headline, `${tpl.id}/${brand}`).toBeTruthy();
          expect(spec.values.url).toBe("portal.test");
          // Each slogan is a complete pair, never undefined text.
          for (const idea of tpl.ideas(data, brand, null)) {
            expect(idea.headline).not.toContain("undefined");
            expect(idea.sub).not.toContain("undefined");
            expect(idea.sub).not.toContain("NaN");
          }
        }
      }
    }
  });

  it("is offered only for its own brand", () => {
    expect(templatesFor("bank").map((t) => t.id)).toContain("deposit");
    expect(templatesFor("irf").map((t) => t.id)).not.toContain("deposit");
    expect(templatesFor("irf").map((t) => t.id)).toContain("growth");
    for (const brand of ["irf", "bank"] as const) {
      expect(templatesFor(brand).every((t) => t.brands.includes(brand))).toBe(true);
    }
  });
});

describe("live figures in the copy", () => {
  it("quotes the top deposit rate and its term", () => {
    const v = values("deposit");
    expect(v.figure).toBe("16%");
    expect(v.figureNote).toBe("-dək");
    expect(v.caption).toBe("12 aylıq depozit üzrə");
    expect(v.sub).toBe("3, 6, 9 və ya 12 aylıq depozit — illik 16%-dək gəlir.");
    expect(v.legal).toContain("1 dekabr 2026");
  });

  it("leads the credit poster with the free span when there is one", () => {
    const v = values("credit");
    expect(v.figure).toBe("0%");
    expect(v.caption).toBe("1–3 ay müddətinə");
    expect(v.sub).toContain("3 ayadək müddətə faiz — 0%.");
  });

  it("never promises a free loan the tiers don't offer", () => {
    const paid: StudioData = {
      ...DATA,
      credit: DATA.credit.map((t) => ({ ...t, annualRatePct: t.annualRatePct + 9 })),
    };
    const v = values("credit", paid);
    expect(v.figure).toBe("9%");
    for (const idea of TEMPLATES.credit.ideas(paid, "bank", null)) {
      expect(`${idea.headline} ${idea.sub}`).not.toMatch(/0%|faizsiz/i);
    }
    expect(v.sub).toContain("İllik 9%-dən başlayır.");
  });

  it("describes the first bond series, or the chosen one", () => {
    const first = values("bond");
    expect(first.series).toBe("A1");
    expect(first.nominal).toBe(`25,00${NBSP}₼`);
    expect(first.rate).toBe("illik 20%");
    expect(first.coupon).toBe("hər ay kupon");
    expect(first.maturity).toBe("Bitmə: 12 iyn 2027");

    const second = buildSpec(DATA, "bank", "bond", LOOK, { ...EMPTY_SLOT, variant: "B2" }).values;
    expect(second.series).toBe("B2");
    expect(second.coupon).toBe("hər 3 ayda kupon");
    expect(second.sub).toContain("B2: illik 18% kupon");
  });

  it("still makes a bond poster with no live series", () => {
    const v = values("bond", BARE);
    expect(v.series).toBe("Yeni seriya");
    expect(v.nominal).toBe("");
  });

  it("measures growth over the chosen period and says which way it went", () => {
    const y1 = values("growth", DATA, "irf");
    expect(y1.period).toBe("y1");
    expect(y1.figure).toBe("+150%");
    expect(y1.figureLabel).toBe("Son 1 il");
    expect(y1.sub).toBe("İRF payının qiyməti son 1 ildə 150% artıb.");
    expect(y1.caption).toBe(`1 pay = 30,00${NBSP}₼`);

    const m1 = buildSpec(DATA, "irf", "growth", LOOK, { ...EMPTY_SLOT, variant: "m1" }).values;
    expect(m1.period).toBe("m1");
    expect(m1.figure).toBe("−6,3%");
    expect(m1.sub).toContain("son 1 ayda 6,3% azalıb.");
  });

  it("falls back to a period the history covers", () => {
    const young: StudioData = {
      ...DATA,
      fund: { ...DATA.fund!, changes: { ...DATA.fund!.changes, y1: null, ytd: null } },
    };
    expect(values("growth", young, "irf").period).toBe("all");
    // An unknown or uncovered variant is ignored rather than trusted.
    expect(
      buildSpec(young, "irf", "growth", LOOK, { ...EMPTY_SLOT, variant: "y1" }).values.period,
    ).toBe("all");
  });
});

describe("availability", () => {
  it("switches off the templates whose live data is missing", () => {
    expect(TEMPLATES.growth.available(BARE)).toBe(false);
    expect(TEMPLATES.share.available(BARE)).toBe(false);
    expect(TEMPLATES.mix.available(BARE)).toBe(false);
    expect(TEMPLATES.trust.available(BARE)).toBe(false);
    expect(TEMPLATES.bond.available(BARE)).toBe(true);
    expect(TEMPLATES.manifest.available(BARE)).toBe(true);
  });

  it("opens each brand on a template that can be drawn", () => {
    expect(firstTemplate("bank", DATA)).toBe("deposit");
    expect(firstTemplate("irf", DATA)).toBe("growth");
    expect(firstTemplate("irf", BARE)).toBe("reward");
  });
});

describe("drafts", () => {
  it("lets a typed-over field win, and only that field", () => {
    const spec = buildSpec(DATA, "bank", "deposit", LOOK, {
      ...EMPTY_SLOT,
      edits: { figure: "18%", cta: "" },
    });
    expect(spec.values.figure).toBe("18%");
    expect(spec.values.cta).toBe("");
    expect(spec.values.caption).toBe("12 aylıq depozit üzrə");
  });

  it("re-reads everything untouched from the data of the day", () => {
    const slot = { ...EMPTY_SLOT, edits: { headline: "Mənim şüarım" } };
    const later: StudioData = {
      ...DATA,
      asOfIso: "2027-01-15",
      deposit: DATA.deposit.map((t) => ({ ...t, annualRatePct: t.annualRatePct + 2 })),
    };
    const spec = buildSpec(later, "bank", "deposit", LOOK, slot);
    expect(spec.values.headline).toBe("Mənim şüarım");
    expect(spec.values.figure).toBe("18%");
    expect(spec.values.sub).toContain("illik 18%-dək");
    expect(spec.values.legal).toContain("15 yanvar 2027");
  });

  it("cycles the slogans and survives an index from an older draft", () => {
    const ideas = TEMPLATES.deposit.ideas(DATA, "bank", null);
    const at = (idea: number) =>
      buildSpec(DATA, "bank", "deposit", LOOK, { ...EMPTY_SLOT, idea }).values.headline;
    expect(at(0)).toBe(ideas[0].headline);
    expect(at(1)).toBe(ideas[1].headline);
    expect(at(ideas.length)).toBe(ideas[0].headline);
    expect(at(-1)).toBe(ideas[ideas.length - 1].headline);
  });

  it("prints the given address instead of the host", () => {
    expect(
      buildSpec(DATA, "bank", "deposit", LOOK, EMPTY_SLOT, "ismayilbank.az").values.url,
    ).toBe("ismayilbank.az");
  });
});

describe("Aktivlər posters", () => {
  it("opens on gold, with its yearly change and price in manat", () => {
    const v = values("asset");
    expect(v.asset).toBe("gold");
    expect(v.eyebrow).toBe("Qızıl");
    expect(v.figure).toBe("+20%");
    expect(v.figureLabel).toBe("Son 1 il");
    expect(v.caption).toBe(`GLDM · 1 pay = 102,00${NBSP}₼`);
    expect(v.badge).toBe("1 ₼-dən");
    expect(v.sub).toContain("1 ₼-dən, komissiyasız");
    expect(v.legal).toContain("depozit balansına daxil deyil");
  });

  it("never dresses a fall up as a gain", () => {
    const btc = buildSpec(DATA, "bank", "asset", LOOK, { ...EMPTY_SLOT, variant: "btc" }).values;
    // Down over the year: the poster shows the price, not the change.
    expect(btc.figure).toBe(`68,00${NBSP}₼`);
    expect(btc.figureLabel).toBe("1 IBIT payı");
    for (const idea of TEMPLATES.asset.ideas(DATA, "bank", "btc")) {
      expect(idea.sub).not.toMatch(/artıb|azalıb|%/);
    }
  });

  it("boasts only about a rise, and names its period", () => {
    const ideas = TEMPLATES.asset.ideas(DATA, "bank", "gold");
    expect(ideas.some((i) => i.sub.startsWith("Son 1 ildə qiyməti 20% artıb."))).toBe(true);
  });

  it("offers every asset plus all of them together", () => {
    expect(TEMPLATES.asset.variants?.(DATA, "bank")?.items.map((i) => i.id)).toEqual([
      "gold",
      "btc",
      "all",
    ]);
    const all = buildSpec(DATA, "bank", "asset", LOOK, { ...EMPTY_SLOT, variant: "all" }).values;
    expect(all.asset).toBe("all");
    expect(all.sub).toContain("Qızıl, Bitcoin");
  });

  it("is switched off when no prices came back", () => {
    expect(TEMPLATES.asset.available(BARE)).toBe(false);
  });
});

describe("Xəbər posters", () => {
  const at = (variant: string | null, edits: Record<string, string> = {}) =>
    buildSpec(DATA, "irf", "article", LOOK, { ...EMPTY_SLOT, variant, edits }).values;

  it("shows the post as published, the newest one first", () => {
    const v = at(null);
    expect(v.article).toBe("n2");
    expect(v.headline).toBe("Yeni sınaq xəbəri");
    expect(v.sub).toBe("Birinci sətir.\n\nİkinci sətir.");
    expect(v.photo).toBe("https://example.test/sekil.jpg");
    expect(v.eyebrow).toBe("Xəbər · 1 dekabr 2026");
    expect(v.ticker).toBe("BTC-USD, İRF");
    // A news item sells nothing: no button unless he types one.
    expect(v.cta).toBe("");
  });

  it("opens the chosen post, and the newest when that one is gone", () => {
    expect(at("n1").headline).toBe("Köhnə sınaq xəbəri");
    expect(at("n1").photo).toBe("");
    expect(at("silinib").article).toBe("n2");
  });

  it("lists every post with its date", () => {
    const list = TEMPLATES.article.variants?.(DATA, "irf");
    expect(list?.dropdown).toBe(true);
    expect(list?.items).toEqual([
      { id: "n2", label: "1 dek 2026 — Yeni sınaq xəbəri" },
      { id: "n1", label: "5 okt 2026 — Köhnə sınaq xəbəri" },
    ]);
  });

  it("is switched off without news", () => {
    expect(TEMPLATES.article.available(BARE)).toBe(false);
  });

  it("never carries what was typed over one post to another", () => {
    const typed = { variant: "n2", idea: 0, edits: { headline: "Qısa", sub: "Mətn", cta: "Bax" } };
    expect(switchVariant(TEMPLATES.article, typed, "n1")).toEqual({
      variant: "n1",
      idea: 0,
      edits: {},
    });
    expect(switchVariant(TEMPLATES.article, typed, "n2")).toBe(typed);
  });

  it("resets to the same post, not to the newest", () => {
    const typed = { variant: "n1", idea: 0, edits: { headline: "Qısa" } };
    expect(resetSlot(TEMPLATES.article, typed)).toEqual({ variant: "n1", idea: 0, edits: {} });
  });
});

describe("switching a variant elsewhere", () => {
  it("drops the typed figures and keeps the typed slogan", () => {
    const typed = { variant: "A1", idea: 2, edits: { headline: "Şüarım", rate: "illik 99%" } };
    expect(switchVariant(TEMPLATES.bond, typed, "B2")).toEqual({
      variant: "B2",
      idea: 2,
      edits: { headline: "Şüarım" },
    });
    expect(resetSlot(TEMPLATES.bond, typed)).toEqual(EMPTY_SLOT);
  });
});
