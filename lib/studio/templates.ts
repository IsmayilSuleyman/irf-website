import { USD_TO_AZN, formatGrouped, formatGroupedTrim } from "@/lib/portfolio";
import {
  PERIODS,
  azDate,
  azn,
  cheapestSpan,
  joinOr,
  monthsLabel,
  ratePct,
  signedPct,
  sortedTerms,
  topTerm,
} from "@/lib/studio/facts";
import {
  assetArt,
  bondArt,
  creditArt,
  depositArt,
  growthArt,
  manifestArt,
  mixArt,
  newsArt,
  reasonsArt,
  rewardArt,
  shareArt,
  trustArt,
  type GEnv,
} from "@/lib/studio/graphics";
import type {
  AssetFact,
  AssetKey,
  Brand,
  MotifId,
  NewsFact,
  PeriodId,
  PosterSpec,
  StudioData,
  StyleId,
  TemplateId,
} from "@/lib/studio/types";

// The template registry: what each poster says by default, which of its
// texts can be typed over, and which picture goes with it.
//
// Default copy is BUILT from the live figures, never stored: a draft keeps
// only the fields İsmayıl typed over (`edits`), a slogan index and a
// variant id, and everything else is recomputed from today's data when the
// studio opens. A poster reopened next month quotes next month's rates.

export type FieldDef = {
  key: string;
  label: string;
  multiline?: boolean;
  /** Height of a multiline field, and how much text it takes. */
  rows?: number;
  maxLength?: number;
  hint?: string;
};

export type Idea = { headline: string; sub: string };

export type VariantList = {
  /** Label of the chip row: "Seriya", "Dövr". */
  title: string;
  items: { id: string; label: string }[];
  /** Too many or too long for chips: offered as a drop-down. */
  dropdown?: boolean;
};

export type TemplateDef = {
  id: TemplateId;
  label: string;
  /** What it advertises, in a few words. */
  blurb: string;
  brands: Brand[];
  /** ASCII slug for file names. */
  slug: string;
  /** Fields beyond the common ones (eyebrow, headline, sub, cta, …). */
  fields: FieldDef[];
  /** Takes the place of TOP_FIELDS where those labels don't fit. */
  topFields?: FieldDef[];
  /** Every variant is a text of its own (a news item), so what was typed
   *  over one says nothing about the next. */
  ownTexts?: boolean;
  /** false when the live data the template is built on is missing. */
  available(data: StudioData): boolean;
  /** Everything except the headline and sub, which come from ideas(). */
  defaults(data: StudioData, brand: Brand, variant: string | null): Record<string, string>;
  /** Slogans; the first is the default. */
  ideas(data: StudioData, brand: Brand, variant: string | null): Idea[];
  variants?(data: StudioData, brand: Brand): VariantList | null;
  /** The picture half. Left out where the renderer lays out the whole page
   *  itself (lib/studio/article.ts). */
  art?(g: GEnv): void;
};

const FIGURE_FIELDS: FieldDef[] = [
  { key: "figureLabel", label: "Rəqəmin üstü" },
  { key: "figure", label: "Rəqəm" },
  { key: "figureNote", label: "Şəkilçi", hint: "Rəqəmdən sonra kiçik yazı: -dək, -dən" },
  { key: "caption", label: "Rəqəmin altı" },
];

export const TOP_FIELDS: FieldDef[] = [
  { key: "eyebrow", label: "Üst yazı" },
  {
    key: "headline",
    label: "Başlıq",
    multiline: true,
    hint: "*Ulduz* arasına aldığın söz vurğulanır. Enter — yeni sətir.",
  },
  { key: "sub", label: "Alt mətn", multiline: true },
];

export const BOTTOM_FIELDS: FieldDef[] = [
  { key: "cta", label: "Düymə" },
  { key: "url", label: "Sayt ünvanı" },
  { key: "legal", label: "Kiçik qeyd", multiline: true },
  {
    key: "badge",
    label: "Nişan",
    hint: "Küncdəki möhür: YENİ, 0% … «İRF» yazsan, payın canlı qiyməti çıxır. Boş qalsa görünmür.",
  },
];

const asOfNote = (data: StudioData): string =>
  `Şərtlər ${azDate(data.asOfIso)} tarixinə olan məlumata əsasən göstərilib.`;

const PAST_PERFORMANCE = "Keçmiş gəlirlilik gələcək nəticələrə zəmanət vermir.";

/** "3, 6, 9 və ya 12" for a short tier list, "1–12" for a long one. */
function termsPhrase(months: number[]): string {
  if (months.length === 0) return "";
  return months.length <= 5
    ? joinOr(months)
    : `${months[0]}–${months[months.length - 1]}`;
}

// ── Depozit ──────────────────────────────────────────────────────────────

function depositFacts(data: StudioData) {
  const top = topTerm(data.deposit);
  const months = sortedTerms(data.deposit).map((t) => t.termMonths);
  const rates = data.deposit.map((t) => t.annualRatePct);
  return {
    top,
    topRate: top ? ratePct(top.annualRatePct) : "—",
    lowRate: rates.length > 0 ? ratePct(Math.min(...rates)) : "—",
    terms: termsPhrase(months),
  };
}

const deposit: TemplateDef = {
  id: "deposit",
  label: "Depozit",
  blurb: "İllik faiz və müddət pillələri",
  brands: ["bank"],
  slug: "depozit",
  fields: FIGURE_FIELDS,
  available: (data) => data.deposit.length > 0,
  defaults(data) {
    const f = depositFacts(data);
    return {
      eyebrow: "Depozit",
      figureLabel: "İllik",
      figure: f.topRate,
      figureNote: "-dək",
      caption: f.top ? `${f.top.termMonths} aylıq depozit üzrə` : "",
      cta: "Qazancını hesabla",
      legal: asOfNote(data),
    };
  },
  ideas(data) {
    const f = depositFacts(data);
    return [
      {
        headline: "Pulun *işləsin*, sən dincəl.",
        sub: `${f.terms} aylıq depozit — illik ${f.topRate}-dək gəlir.`,
      },
      {
        headline: "Yığımın *böyüsün*.",
        sub: `Depozit aç, müddətin sonunda qazancını götür — illik ${f.topRate}-dək.`,
      },
      {
        headline: "Müddət uzandıqca faiz *artır*.",
        sub: `İllik ${f.lowRate}-dən ${f.topRate}-dək: müddəti özün seç.`,
      },
      {
        headline: "Balışın altında yox, *bankda* saxla.",
        sub: `İsmayılBank depoziti: illik ${f.topRate}-dək, şərtlər şəffaf.`,
      },
      {
        headline: "Sabahın pulu *bu gündən* başlayır.",
        sub: `${f.terms} ay — müddəti seç, qazancını əvvəlcədən hesabla.`,
      },
    ];
  },
  art: depositArt,
};

// ── Kredit ───────────────────────────────────────────────────────────────

function creditFacts(data: StudioData) {
  const cheap = cheapestSpan(data.credit);
  const sorted = sortedTerms(data.credit);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  return {
    cheap,
    rate: cheap ? ratePct(cheap.ratePct) : "—",
    maxRate: last ? ratePct(Math.max(...sorted.map((t) => t.annualRatePct))) : "—",
    range: first && last ? monthsLabel(first.termMonths, last.termMonths) : "",
    // "3 ayadək" when the cheapest span starts at the shortest term.
    span: cheap
      ? first && cheap.from === first.termMonths && cheap.to > cheap.from
        ? `${cheap.to} ayadək`
        : monthsLabel(cheap.from, cheap.to)
      : "",
  };
}

const credit: TemplateDef = {
  id: "credit",
  label: "Kredit",
  blurb: "Ən aşağı faiz və müddətlər",
  brands: ["bank"],
  slug: "kredit",
  fields: FIGURE_FIELDS,
  available: (data) => data.credit.length > 0,
  defaults(data) {
    const f = creditFacts(data);
    return {
      eyebrow: "Kredit",
      figureLabel: "İllik faiz",
      figure: f.rate,
      figureNote: "-dən",
      caption: f.cheap ? `${monthsLabel(f.cheap.from, f.cheap.to)} müddətinə` : "",
      cta: "Krediti hesabla",
      legal: asOfNote(data),
    };
  },
  ideas(data) {
    const f = creditFacts(data);
    const free = f.cheap?.ratePct === 0;
    const lead = free
      ? `${f.span} müddətə faiz — 0%.`
      : `İllik ${f.rate}-dən başlayır.`;
    return [
      {
        headline: "Lazım olanda — *yanındayıq*.",
        sub: `50–2000 ₼ kredit, ${f.range} müddətinə. ${lead}`,
      },
      {
        headline: free ? "*Faizsiz* başla." : "Sərfəli *kredit*.",
        sub: `Qısa müddətə ${f.rate}, uzun müddətə ${f.maxRate}-dək. 50–2000 ₼.`,
      },
      {
        headline: "Planın var? *Büdcəsi* bizdən.",
        sub: `${f.range} müddət, illik ${f.rate}-dən. Şərtlər açıqdır.`,
      },
      {
        headline: "Gözləmə, *hesabla*.",
        sub: "Kalkulyatorda məbləği və müddəti seç — aylıq ödənişini dərhal gör.",
      },
    ];
  },
  art: creditArt,
};

// ── İstiqraz ─────────────────────────────────────────────────────────────

const couponPhrase = (periodMonths: number): string =>
  periodMonths <= 1 ? "hər ay kupon" : `hər ${periodMonths} ayda kupon`;

const bond: TemplateDef = {
  id: "bond",
  label: "İstiqraz",
  blurb: "Seriya sertifikatı və kupon",
  brands: ["bank"],
  slug: "istiqraz",
  fields: [
    { key: "series", label: "Seriya" },
    { key: "nominal", label: "Nominal" },
    { key: "rate", label: "Kupon faizi" },
    { key: "coupon", label: "Kupon dövrü" },
    { key: "maturity", label: "Bitmə" },
  ],
  // Works without a live series too — a new buraxılış can be announced by hand.
  available: () => true,
  variants(data) {
    if (data.bonds.length < 2) return null;
    return {
      title: "Seriya",
      items: data.bonds.map((b) => ({ id: b.name, label: b.name })),
    };
  },
  defaults(data, _brand, variant) {
    const b = data.bonds.find((x) => x.name === variant) ?? data.bonds[0];
    return {
      eyebrow: "İstiqraz",
      series: b?.name ?? "Yeni seriya",
      nominal: b ? azn(b.faceAzn) : "",
      rate: b ? `illik ${ratePct(b.ratePct)}` : "",
      coupon: b ? couponPhrase(b.periodMonths) : "",
      maturity: b ? `Bitmə: ${azDate(b.maturityIso, true)}` : "",
      cta: "Seriyalara bax",
      legal: asOfNote(data),
    };
  },
  ideas(data, _brand, variant) {
    const b = data.bonds.find((x) => x.name === variant) ?? data.bonds[0];
    const terms = b
      ? `${b.name}: illik ${ratePct(b.ratePct)} kupon, ${
          b.periodMonths <= 1 ? "hər ay" : `hər ${b.periodMonths} ayda bir`
        } ödəniş.`
      : "İsmayılBank istiqrazı: sabit kupon, açıq şərtlər.";
    const monthly = !b || b.periodMonths <= 1;
    return [
      {
        headline: monthly ? "Hər ay *kupon*, hər ay gəlir." : "Sabit *kupon*, sabit gəlir.",
        sub: `${terms} Müddət sonunda nominal geri qaytarılır.`,
      },
      {
        headline: "Pulunun *sertifikatı* olsun.",
        sub: terms,
      },
      {
        headline: "Sabit gəlir, *sakit* yuxu.",
        sub: `${terms} İstəsən, müddət bitmədən bazarda sat.`,
      },
      {
        headline: "Al, saxla, *kupon yığ*.",
        sub: "Kupon vaxtında hesabına gəlir, müddət sonunda nominal qayıdır.",
      },
    ];
  },
  art: bondArt,
};

// ── Gündəlik mükafat ─────────────────────────────────────────────────────

const reward: TemplateDef = {
  id: "reward",
  label: "Mükafat",
  blurb: "Gündəlik üzvlük mükafatı",
  brands: ["bank", "irf"],
  slug: "mukafat",
  fields: FIGURE_FIELDS.filter((f) => f.key !== "figureNote"),
  available: (data) => data.rewardAzn > 0,
  defaults(data) {
    return {
      eyebrow: "Gündəlik mükafat",
      figureLabel: "Hər gün",
      figure: `+${azn(data.rewardAzn)}`,
      caption: `30 gün = ${azn(data.rewardAzn * 30)}`,
      cta: "Mükafatını götür",
      legal: "",
    };
  },
  ideas(data) {
    const amount = azn(data.rewardAzn);
    return [
      {
        headline: "Hər gün bax, hər gün *qazan*.",
        sub: `Portala gündə bir dəfə daxil ol — ${amount} mükafat depozitinə əlavə olunsun.`,
      },
      {
        headline: "Bir toxunuş — *bir mükafat*.",
        sub: `Gündə ${amount}. Kiçik görünür, ayın sonunda ${azn(data.rewardAzn * 30)} edir.`,
      },
      {
        headline: "Ardıcıllığı *qırma*.",
        sub: "Hər gün götür — günlər üst-üstə yığıldıqca mükafat da yığılır.",
      },
    ];
  },
  art: rewardArt,
};

// ── Şəffaflıq ────────────────────────────────────────────────────────────

const trust: TemplateDef = {
  id: "trust",
  label: "Şəffaflıq",
  blurb: "Bankın likvidlik nisbəti",
  brands: ["bank"],
  slug: "seffafliq",
  fields: [
    { key: "figure", label: "Rəqəm" },
    { key: "figureLabel", label: "Rəqəmin altı" },
    { key: "caption", label: "İzah" },
  ],
  available: (data) => data.liquidityPct != null,
  defaults(data) {
    return {
      eyebrow: "Şəffaflıq",
      figure: data.liquidityPct != null ? `${formatGrouped(data.liquidityPct, 0)}%` : "—",
      figureLabel: "Likvidlik nisbəti",
      caption: "cəlb olunan vəsaitin azad hissəsi",
      cta: "Rəqəmlərə bax",
      legal: `Göstərici ${azDate(data.asOfIso)} tarixinə olan balansa əsasən hesablanıb.`,
    };
  },
  ideas() {
    return [
      {
        headline: "Şəffaf bank. *Açıq* rəqəmlər.",
        sub: "Depozitlər, kreditlər və likvidlik — hamısı portalda, hər gün yenilənir.",
      },
      {
        headline: "Pulunun harada olduğunu *bil*.",
        sub: "Bankın balansı gizli deyil: cəlb olunan vəsait və verilən kreditlər göz qabağındadır.",
      },
      {
        headline: "Gizli heç nə *yoxdur*.",
        sub: "İsmayılBank öz rəqəmlərini hamıya göstərir — bax, sonra qərar ver.",
      },
    ];
  },
  art: trustArt,
};

// ── Gəlirlilik ───────────────────────────────────────────────────────────

const PERIOD_ORDER: PeriodId[] = ["y1", "all", "ytd", "m3", "m1"];

function growthPeriod(data: StudioData, variant: string | null): PeriodId {
  const changes = data.fund?.changes;
  if (!changes) return "y1";
  if (variant && changes[variant as PeriodId]) return variant as PeriodId;
  return PERIOD_ORDER.find((p) => changes[p] != null) ?? "y1";
}

const growth: TemplateDef = {
  id: "growth",
  label: "Gəlirlilik",
  blurb: "Pay qiymətinin dəyişməsi",
  brands: ["irf"],
  slug: "gelirlilik",
  fields: FIGURE_FIELDS.filter((f) => f.key !== "figureNote"),
  available: (data) =>
    data.fund != null && Object.values(data.fund.changes).some((c) => c != null),
  variants(data) {
    const changes = data.fund?.changes;
    if (!changes) return null;
    const items = PERIODS.filter((p) => changes[p.id] != null).map((p) => ({
      id: p.id,
      label: p.label,
    }));
    return items.length > 1 ? { title: "Dövr", items } : null;
  },
  defaults(data, _brand, variant) {
    const period = growthPeriod(data, variant);
    const change = data.fund?.changes[period];
    const meta = PERIODS.find((p) => p.id === period);
    return {
      eyebrow: "Gəlirlilik",
      period,
      figureLabel: meta?.title ?? "",
      figure: change ? signedPct(change.pct) : "—",
      caption: data.fund ? `1 pay = ${azn(data.fund.unitPrice)}` : "",
      cta: "Portfelə bax",
      legal: PAST_PERFORMANCE,
    };
  },
  ideas(data, _brand, variant) {
    const period = growthPeriod(data, variant);
    const change = data.fund?.changes[period];
    const meta = PERIODS.find((p) => p.id === period);
    const moved = change
      ? `İRF payının qiyməti ${meta?.phrase ?? ""} ${formatGroupedTrim(
          Math.abs(change.pct * 100),
          1,
        )}% ${change.pct >= 0 ? "artıb" : "azalıb"}.`
      : "İRF payının qiyməti hər gün qeyd olunur.";
    return [
      { headline: "Rifah *zamanla* böyüyür.", sub: moved },
      {
        headline: "Səbir — ən yaxşı *investisiya*.",
        sub: `${moved} Portfelini portalda canlı izlə.`,
      },
      {
        headline: "Rəqəmlər *danışsın*.",
        sub: moved,
      },
      {
        headline: "Hər gün qeyd olunur, hər gün *görünür*.",
        sub: "Fondun pay qiyməti hər gün yenilənir — tarixçə bütünlüklə portaldadır.",
      },
    ];
  },
  art: growthArt,
};

// ── Pay ──────────────────────────────────────────────────────────────────

const share: TemplateDef = {
  id: "share",
  label: "Pay",
  blurb: "Bir payın bugünkü qiyməti",
  brands: ["irf"],
  slug: "pay",
  fields: FIGURE_FIELDS.filter((f) => f.key !== "figureNote"),
  available: (data) => data.fund != null,
  defaults(data) {
    return {
      eyebrow: "Pay bazarı",
      figureLabel: "1 payın qiyməti",
      figure: data.fund ? azn(data.fund.unitPrice) : "—",
      caption: `${azDate(data.asOfIso)} tarixinə`,
      cta: "Bazara keç",
      legal: `Pay qiyməti hər gün dəyişir. ${PAST_PERFORMANCE}`,
    };
  },
  ideas(data) {
    const price = data.fund ? azn(data.fund.unitPrice) : "";
    return [
      {
        headline: "Fonda *ortaq* ol.",
        sub: "İRF payını portaldakı bazardan al — portfel sənin üçün işləsin.",
      },
      {
        headline: "Kiçik başla, *böyük* düşün.",
        sub: price
          ? `Bir payla başlamaq olar: bugünkü qiymət ${price}.`
          : "Bir payla başlamaq olar.",
      },
      {
        headline: "Bir pay — *bir addım*.",
        sub: "Al, sat, saxla: pay bazarı portalın içindədir.",
      },
    ];
  },
  art: shareArt,
};

// ── Portfel ──────────────────────────────────────────────────────────────

const mix: TemplateDef = {
  id: "mix",
  label: "Portfel",
  blurb: "Sektorlar üzrə bölgü",
  brands: ["irf"],
  slug: "portfel",
  fields: [],
  available: (data) => (data.fund?.sectors.length ?? 0) > 0,
  defaults(data) {
    return {
      eyebrow: "Portfel",
      cta: "Portfelə bax",
      legal: `Bölgü ${azDate(data.asOfIso)} tarixinə olan vəziyyəti göstərir.`,
    };
  },
  ideas(data) {
    const f = data.fund;
    const spread = f
      ? `Fondun vəsaiti ${f.holdingCount} aktiv və ${f.sectorCount} sektor arasında bölünüb.`
      : "Fondun vəsaiti müxtəlif aktivlər arasında bölünüb.";
    return [
      { headline: "Bir pay — *bütöv* portfel.", sub: spread },
      {
        headline: "Bütün yumurtalar *bir səbətdə* deyil.",
        sub: spread,
      },
      {
        headline: "Bölünmüş risk — *sakit* yuxu.",
        sub: `${spread} Tərkib portalda açıqdır.`,
      },
    ];
  },
  art: mixArt,
};

// ── Manifest ─────────────────────────────────────────────────────────────

const manifest: TemplateDef = {
  id: "manifest",
  label: "Manifest",
  blurb: "Fond və bank birlikdə",
  brands: ["irf", "bank"],
  slug: "manifest",
  fields: [
    {
      key: "chips",
      label: "Məhsullar",
      hint: "Vergüllə ayır — xaçın ətrafında düzülür.",
    },
  ],
  available: () => true,
  defaults() {
    return {
      eyebrow: "İsmayıl Maliyyə Xidmətləri",
      chips: "Pay bazarı, Depozit, Kredit, İstiqraz",
      cta: "Portala daxil ol",
      legal: "",
    };
  },
  ideas() {
    const all = "İRF payları, depozit, kredit və istiqraz — hamısı bir girişlə.";
    return [
      { headline: "Ailənin öz *fondu*, öz *bankı*.", sub: all },
      { headline: "Bir giriş. *İki ev.*", sub: all },
      {
        headline: "Rifah *evdən* başlayır.",
        sub: "Yığım da, investisiya da, borc da — öz aramızda, açıq şərtlərlə.",
      },
      {
        headline: "Bizim pulumuz, bizim *qaydalarımız*.",
        sub: all,
      },
    ];
  },
  art: manifestArt,
};

// ── Üç səbəb ─────────────────────────────────────────────────────────────

const reasons: TemplateDef = {
  id: "reasons",
  label: "Üç səbəb",
  blurb: "Üç qısa arqument",
  brands: ["bank", "irf"],
  slug: "uc-sebeb",
  fields: [
    { key: "item1", label: "1-ci səbəb", hint: "Başlıq | izah" },
    { key: "item2", label: "2-ci səbəb" },
    { key: "item3", label: "3-cü səbəb" },
  ],
  available: () => true,
  defaults(data, brand) {
    if (brand === "bank") {
      const d = depositFacts(data);
      const c = creditFacts(data);
      return {
        eyebrow: "Niyə biz?",
        item1: `İllik ${d.topRate}-dək depozit | ${d.terms} ay, qazanc müddət sonunda`,
        item2: `${c.rate}-dən kredit | 50–2000 ₼, ${c.range}`,
        item3: "Kuponlu istiqraz | sabit gəlir, portalın içində bazar",
        cta: "Portala daxil ol",
        legal: asOfNote(data),
      };
    }
    return {
      eyebrow: "Niyə biz?",
      item1: "Canlı qiymətlər | portfelini hər an izlə",
      item2: "Pay bazarı | al, sat, fonda ortaq ol",
      item3: `Gündəlik mükafat | hər gün ${azn(data.rewardAzn)}`,
      cta: "Portala daxil ol",
      legal: "",
    };
  },
  ideas(_data, brand) {
    const name = brand === "bank" ? "İsmayılBank" : "İRF";
    return [
      { headline: `Niyə *${name}*?`, sub: "" },
      { headline: "Üç səbəb. *Bir qərar.*", sub: "" },
      { headline: `*${name}* ilə daha rahat.`, sub: "" },
    ];
  },
  art: reasonsArt,
};

// ── Elan ─────────────────────────────────────────────────────────────────

const news: TemplateDef = {
  id: "news",
  label: "Elan",
  blurb: "Bildiriş görünüşlü xəbər",
  brands: ["bank", "irf"],
  slug: "elan",
  fields: [
    { key: "noteTitle", label: "Bildiriş başlığı" },
    { key: "noteBody", label: "Bildiriş mətni", multiline: true },
  ],
  available: () => true,
  defaults(_data, brand) {
    return {
      eyebrow: "Elan",
      noteTitle: brand === "bank" ? "Yeni təklif" : "Fonddan xəbər",
      noteBody:
        brand === "bank"
          ? "Şərtlər yeniləndi — kalkulyatorda öz variantını hesabla."
          : "Portfeldə yenilik var — təfərrüatlar portalda.",
      cta: "Portala daxil ol",
      legal: "",
    };
  },
  ideas() {
    return [
      { headline: "*Yenilik* var.", sub: "Təfərrüatlar portalda — daxil ol və bax." },
      { headline: "Bunu *bilməlisən*.", sub: "Qısa xəbər, tam mətn portalda." },
      { headline: "*Xəbərin* olsun.", sub: "Təfərrüatlar portalda — daxil ol və bax." },
    ];
  },
  art: newsArt,
};

// ── Aktivlər ─────────────────────────────────────────────────────────────
// The ETFs İsmayılBank buys and keeps for holders (lib/personalAssets): one
// poster per asset, or all of them at once as "Seyf". The selling points
// are the ones /bank itself makes — from 1 ₼, no commission, kept in the
// bank's vault in the holder's name, outside the deposit balance.

const ALL_ASSETS = "all";

const ASSET_COPY: Record<
  AssetKey,
  { eyebrow: string; name: string; heads: string[] }
> = {
  gold: {
    eyebrow: "Qızıl",
    name: "qızıl",
    heads: [
      "Qızıl *heç vaxt* köhnəlmir.",
      "Pulunu *qızıla* çevir.",
      "Əsrlərin *etibarı* — seyfində.",
    ],
  },
  btc: {
    eyebrow: "Bitcoin",
    name: "Bitcoin",
    heads: [
      "Gələcəyin pulu — *bu gün*.",
      "Bitcoin almaq *bu qədər* asan.",
      "Rəqəmsal qızıl, *real* seyf.",
    ],
  },
  sp500: {
    eyebrow: "S&P 500",
    name: "S&P 500",
    heads: [
      "Amerikanın *500 şirkəti* — bir payda.",
      "Bazarın *özünə* investisiya et.",
      "Dünya iqtisadiyyatına *ortaq* ol.",
    ],
  },
  silver: {
    eyebrow: "Gümüş",
    name: "gümüş",
    heads: [
      "*Gümüş* — parlaq seçim.",
      "Qızılın yanında *gümüş* də olsun.",
      "Metal saxla, *dəyər* saxla.",
    ],
  },
};

const VAULT_TERMS = "1 ₼-dən, komissiyasız. Bankın seyfində sənin adına saxlanılır.";

const ASSET_LEGAL =
  "Aktivlər depozit balansına daxil deyil və faiz qazanmır; qiyməti dəyişir. Keçmiş gəlirlilik gələcək nəticələrə zəmanət vermir.";

function pickAsset(data: StudioData, variant: string | null): AssetFact | null {
  if (variant === ALL_ASSETS) return null;
  return (
    data.assets.find((a) => a.key === variant) ??
    data.assets.find((a) => a.key === "gold") ??
    data.assets[0] ??
    null
  );
}

/**
 * The period a poster may boast about: the year, else the shorter windows
 * in order — only one where the price actually ROSE. With none, a poster
 * shows the price instead of a change: a falling asset is advertised on
 * its terms, never on a figure dressed up to look like a gain.
 */
function risingPeriod(a: AssetFact): PeriodId | null {
  const order: PeriodId[] = ["y1", "ytd", "m3", "m1"];
  return order.find((p) => (a.changes[p]?.pct ?? 0) > 0) ?? null;
}

/** "Son 1 ildə qiyməti 24,3% artıb." — only for a rise. */
function movedSentence(a: AssetFact): string {
  const period = risingPeriod(a);
  const ch = period ? a.changes[period] : null;
  const meta = PERIODS.find((p) => p.id === period);
  if (!ch || !meta) return "";
  const pct = formatGroupedTrim(ch.pct * 100, 1);
  const phrase = meta.phrase.charAt(0).toUpperCase() + meta.phrase.slice(1);
  return `${phrase} qiyməti ${pct}% artıb.`;
}

const asset: TemplateDef = {
  id: "asset",
  label: "Aktivlər",
  blurb: "Qızıl, Bitcoin, S&P 500, gümüş",
  brands: ["bank"],
  slug: "aktiv",
  fields: FIGURE_FIELDS.filter((f) => f.key !== "figureNote"),
  available: (data) => data.assets.length > 0,
  variants(data) {
    if (data.assets.length === 0) return null;
    return {
      title: "Aktiv",
      items: [
        ...data.assets.map((a) => ({ id: a.key, label: a.label })),
        ...(data.assets.length > 1 ? [{ id: ALL_ASSETS, label: "Hamısı" }] : []),
      ],
    };
  },
  defaults(data, _brand, variant): Record<string, string> {
    const a = pickAsset(data, variant);
    if (!a) {
      return {
        eyebrow: "Aktivlər",
        asset: ALL_ASSETS,
        cta: "Aktiv al",
        badge: "1 ₼-dən",
        legal: ASSET_LEGAL,
      };
    }
    const period = risingPeriod(a);
    const ch = period ? a.changes[period] : null;
    const price = azn(a.priceUsd * USD_TO_AZN);
    return {
      eyebrow: ASSET_COPY[a.key].eyebrow,
      asset: a.key,
      ...(ch
        ? {
            figureLabel: PERIODS.find((p) => p.id === period)?.title ?? "",
            figure: signedPct(ch.pct),
            caption: `${a.symbol} · 1 pay = ${price}`,
          }
        : {
            figureLabel: `1 ${a.symbol} payı`,
            figure: price,
            caption: "almağa 1 ₼-dən başla",
          }),
      cta: "Aktiv al",
      badge: "1 ₼-dən",
      legal: ASSET_LEGAL,
    };
  },
  ideas(data, _brand, variant) {
    const a = pickAsset(data, variant);
    if (!a) {
      const names = data.assets.map((x) => x.label).join(", ");
      return [
        {
          headline: "Seyfində *qızıl*, Bitcoin və daha çoxu.",
          sub: `İsmayılBank-da ${names} — ${VAULT_TERMS}`,
        },
        {
          headline: "Bir bank — *dörd* aktiv.",
          sub: `${names}: ${VAULT_TERMS}`,
        },
        {
          headline: "Yığımını *çeşidləndir*.",
          sub: `Depozitin yanında ${names}. ${VAULT_TERMS}`,
        },
      ];
    }
    const copy = ASSET_COPY[a.key];
    const moved = movedSentence(a);
    const offer = `İsmayılBank-da ${copy.name} (${a.symbol}) — ${VAULT_TERMS}`;
    return copy.heads.map((headline, i) => ({
      headline,
      sub: i === 1 && moved ? `${moved} ${offer}` : offer,
    }));
  },
  art: assetArt,
};

// ── Xəbər ────────────────────────────────────────────────────────────────
// A post from «Fondumuz haqqında xəbərlər», as published: its own title,
// text, picture and date. Drawn by lib/studio/article.ts.

function pickNews(data: StudioData, variant: string | null): NewsFact | null {
  return data.news.find((n) => n.id === variant) ?? data.news[0] ?? null;
}

const article: TemplateDef = {
  id: "article",
  label: "Xəbər",
  blurb: "Fond xəbəri: şəkil, başlıq və mətn",
  brands: ["irf", "bank"],
  slug: "xeber",
  ownTexts: true,
  topFields: [
    { key: "eyebrow", label: "Tarix sətri" },
    {
      key: "headline",
      label: "Başlıq",
      multiline: true,
      hint: "*Ulduz* arasına aldığın söz vurğulanır. Enter — yeni sətir.",
    },
    { key: "sub", label: "Xəbərin mətni", multiline: true, rows: 7, maxLength: 8000 },
  ],
  fields: [
    {
      key: "ticker",
      label: "Ticker",
      hint: "Vergüllə ayır: İRF, NBIS, BTC-USD. Loqo, qiymət və günlük dəyişmə özü gəlir.",
    },
  ],
  available: (data) => data.news.length > 0,
  variants(data) {
    if (data.news.length === 0) return null;
    return {
      title: "Xəbər",
      dropdown: true,
      items: data.news.map((n) => ({
        id: n.id,
        label: `${azDate(n.dateIso, true)} — ${n.title}`,
      })),
    };
  },
  defaults(data, _brand, variant): Record<string, string> {
    const n = pickNews(data, variant);
    return {
      article: n?.id ?? "",
      dateIso: n?.dateIso ?? "",
      eyebrow: n ? `Xəbər · ${azDate(n.dateIso)}` : "Xəbər",
      photo: n?.imageUrl ?? "",
      focus: "",
      ticker: n?.tickers ?? "",
      cta: "",
    };
  },
  ideas(data, _brand, variant) {
    const n = pickNews(data, variant);
    return [{ headline: n?.title ?? "Xəbərin başlığı", sub: n?.body ?? "" }];
  },
};

// ── Registry ─────────────────────────────────────────────────────────────

export const TEMPLATES: Record<TemplateId, TemplateDef> = {
  deposit,
  credit,
  bond,
  reward,
  trust,
  growth,
  share,
  mix,
  manifest,
  reasons,
  news,
  article,
  asset,
};

const ORDER: Record<Brand, TemplateId[]> = {
  bank: [
    "deposit",
    "credit",
    "bond",
    "asset",
    "reward",
    "trust",
    "reasons",
    "news",
    "article",
    "manifest",
  ],
  irf: ["growth", "share", "mix", "article", "reward", "reasons", "news", "manifest"],
};

export const templatesFor = (brand: Brand): TemplateDef[] =>
  ORDER[brand].map((id) => TEMPLATES[id]);

export function firstTemplate(brand: Brand, data: StudioData): TemplateId {
  return (templatesFor(brand).find((t) => t.available(data)) ?? manifest).id;
}

export const BRAND_NAMES: Record<Brand, { label: string; slug: string }> = {
  irf: { label: "İRF", slug: "irf" },
  bank: { label: "İsmayılBank", slug: "ismayilbank" },
};

// ── Drafts ───────────────────────────────────────────────────────────────

/** What is remembered for one brand + template. */
export type Slot = {
  /** A bond series name or a performance period; null = the default. */
  variant: string | null;
  /** Index into the template's slogans. */
  idea: number;
  /** Only the fields typed over — everything else stays live. */
  edits: Record<string, string>;
};

export const EMPTY_SLOT: Slot = { variant: null, idea: 0, edits: {} };

/**
 * Another series, period, asset or news item in the same slot. Its own
 * figures must show, so what was typed over them goes; a news item is a
 * different text altogether, so there everything goes.
 */
export function switchVariant(tpl: TemplateDef, slot: Slot, id: string): Slot {
  if (tpl.ownTexts) {
    return id === slot.variant ? slot : { ...EMPTY_SLOT, variant: id };
  }
  const edits = { ...slot.edits };
  for (const f of tpl.fields) delete edits[f.key];
  return { ...slot, variant: id, edits };
}

/** Back to the untouched poster — of the same news item, where it is one. */
export const resetSlot = (tpl: TemplateDef, slot: Slot): Slot =>
  tpl.ownTexts ? { ...EMPTY_SLOT, variant: slot.variant } : EMPTY_SLOT;

export type PosterLook = { style: StyleId; motif: MotifId };

/**
 * The spec the renderer takes: live defaults, then the chosen slogan, then
 * whatever was typed over. `site` overrides the address on every poster.
 */
export function buildSpec(
  data: StudioData,
  brand: Brand,
  template: TemplateId,
  look: PosterLook,
  slot: Slot = EMPTY_SLOT,
  site: string | null = null,
): PosterSpec {
  const tpl = TEMPLATES[template];
  const ideas = tpl.ideas(data, brand, slot.variant);
  const idea = ideas.length > 0 ? ideas[((slot.idea % ideas.length) + ideas.length) % ideas.length] : null;
  return {
    brand,
    template,
    style: look.style,
    motif: look.motif,
    values: {
      url: site ?? data.host,
      badge: "",
      legal: "",
      ...tpl.defaults(data, brand, slot.variant),
      ...(idea ? { headline: idea.headline, sub: idea.sub } : {}),
      ...slot.edits,
    },
  };
}
