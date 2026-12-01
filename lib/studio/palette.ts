import type { Brand, StyleId } from "@/lib/studio/types";

// Poster colours. Three looks per house, all drawn from the site's own
// tokens (tailwind.config.ts, globals.css) — the posters are the portal at
// poster scale, not a second identity:
//   · light — the page gradient, glass cards, brand-coloured accents;
//   · dark  — the dark theme's near-black with a brand glow;
//   · bold  — the brand colour itself as the surface (the bank's is the
//             bond certificate's blue), white type.

export type Palette = {
  /** Light-on-dark surface. */
  dark: boolean;
  /** Page gradient, top-left → bottom-right. */
  bg: [string, string, string];
  glowA: string;
  glowB: string;
  ink: string;
  body: string;
  muted: string;
  /** Vurğulanan sözlər, the eyebrow, live highlights inside cards. */
  accent: string;
  /** Band painted behind accent words where colour alone can't carry it. */
  marker: string | null;
  cta: string;
  ctaInk: string;
  ctaShadow: string;
  card: string;
  cardBorder: string;
  cardShadow: string;
  cardInk: string;
  cardBody: string;
  cardMuted: string;
  /** Tinted fill inside cards. */
  soft: string;
  line: string;
  /** Hero figure gradient. */
  figure: [string, string];
  /** Highlighted bar gradient, top → bottom. */
  bar: [string, string];
  /** "r,g,b" of the quiet bars / chart fills. */
  tint: string;
  /** The logo mark's two shades. */
  markA: string;
  markB: string;
  /** Which wordmark cut-out sits beside the mark. */
  word: "black" | "white";
  /** "r,g,b" and strength of the background motif. */
  motif: string;
  motifAlpha: number;
};

const LIGHT_INK = {
  ink: "#111111",
  body: "rgba(17,17,17,0.60)",
  muted: "rgba(17,17,17,0.45)",
  cardInk: "#111111",
  cardBody: "rgba(17,17,17,0.60)",
  cardMuted: "rgba(17,17,17,0.45)",
  line: "rgba(17,17,17,0.10)",
} as const;

const DARK_INK = {
  ink: "#f3f7f4",
  body: "rgba(240,245,242,0.68)",
  muted: "rgba(240,245,242,0.50)",
  cardInk: "#f3f7f4",
  cardBody: "rgba(240,245,242,0.68)",
  cardMuted: "rgba(240,245,242,0.50)",
  line: "rgba(255,255,255,0.11)",
} as const;

const BOLD_INK = {
  ink: "#ffffff",
  body: "rgba(255,255,255,0.86)",
  muted: "rgba(255,255,255,0.70)",
  cardInk: "#ffffff",
  cardBody: "rgba(255,255,255,0.86)",
  cardMuted: "rgba(255,255,255,0.68)",
  line: "rgba(255,255,255,0.22)",
} as const;

const PALETTES: Record<Brand, Record<StyleId, Palette>> = {
  irf: {
    light: {
      dark: false,
      bg: ["#ffffff", "#f1fbf5", "#dcf5e5"],
      glowA: "rgba(34,197,94,0.26)",
      glowB: "rgba(22,163,74,0.14)",
      ...LIGHT_INK,
      accent: "#16a34a",
      marker: null,
      cta: "#16a34a",
      ctaInk: "#ffffff",
      ctaShadow: "rgba(22,163,74,0.34)",
      card: "rgba(255,255,255,0.90)",
      cardBorder: "rgba(22,163,74,0.20)",
      cardShadow: "rgba(21,92,48,0.17)",
      soft: "rgba(22,163,74,0.10)",
      figure: ["#15803d", "#22c55e"],
      bar: ["#22c55e", "#15803d"],
      tint: "22,163,74",
      markA: "#188038",
      markB: "#1ea346",
      word: "black",
      motif: "22,163,74",
      motifAlpha: 0.075,
    },
    dark: {
      dark: true,
      bg: ["#070b08", "#0b130e", "#0a1d12"],
      glowA: "rgba(34,197,94,0.30)",
      glowB: "rgba(16,185,129,0.16)",
      ...DARK_INK,
      accent: "#34d399",
      marker: null,
      cta: "#22c55e",
      ctaInk: "#04210f",
      ctaShadow: "rgba(34,197,94,0.36)",
      card: "rgba(255,255,255,0.065)",
      cardBorder: "rgba(255,255,255,0.13)",
      cardShadow: "rgba(0,0,0,0.45)",
      soft: "rgba(52,211,153,0.14)",
      figure: ["#d1fae5", "#34d399"],
      bar: ["#6ee7b7", "#10b981"],
      tint: "52,211,153",
      markA: "#22c55e",
      markB: "#6ee7b7",
      word: "white",
      motif: "255,255,255",
      motifAlpha: 0.05,
    },
    bold: {
      dark: true,
      bg: ["#0b4f27", "#11803a", "#1aa64b"],
      glowA: "rgba(255,255,255,0.20)",
      glowB: "rgba(3,38,17,0.34)",
      ...BOLD_INK,
      accent: "#ffffff",
      marker: "rgba(255,255,255,0.20)",
      cta: "#ffffff",
      ctaInk: "#0b4f27",
      ctaShadow: "rgba(3,38,17,0.30)",
      card: "rgba(255,255,255,0.14)",
      cardBorder: "rgba(255,255,255,0.30)",
      cardShadow: "rgba(3,38,17,0.30)",
      soft: "rgba(255,255,255,0.16)",
      figure: ["#ffffff", "#d1fae5"],
      bar: ["#ffffff", "#bbf7d0"],
      tint: "255,255,255",
      markA: "#ffffff",
      markB: "rgba(255,255,255,0.72)",
      word: "white",
      motif: "255,255,255",
      motifAlpha: 0.09,
    },
  },
  bank: {
    light: {
      dark: false,
      bg: ["#ffffff", "#f2f6fe", "#dde7fb"],
      glowA: "rgba(47,97,216,0.24)",
      glowB: "rgba(96,165,250,0.16)",
      ...LIGHT_INK,
      accent: "#2f61d8",
      marker: null,
      cta: "#2f61d8",
      ctaInk: "#ffffff",
      ctaShadow: "rgba(47,97,216,0.34)",
      card: "rgba(255,255,255,0.90)",
      cardBorder: "rgba(47,97,216,0.20)",
      cardShadow: "rgba(30,58,138,0.17)",
      soft: "rgba(47,97,216,0.10)",
      figure: ["#1e3a8a", "#3b74f0"],
      bar: ["#4f83f1", "#2854be"],
      tint: "47,97,216",
      markA: "#1c2267",
      markB: "#1347a3",
      word: "black",
      motif: "47,97,216",
      motifAlpha: 0.075,
    },
    dark: {
      dark: true,
      bg: ["#06080d", "#0a0f1f", "#0b1530"],
      glowA: "rgba(47,97,216,0.44)",
      glowB: "rgba(96,165,250,0.16)",
      ...DARK_INK,
      accent: "#7aa7ff",
      marker: null,
      cta: "#3b6fe6",
      ctaInk: "#ffffff",
      ctaShadow: "rgba(47,97,216,0.48)",
      card: "rgba(255,255,255,0.065)",
      cardBorder: "rgba(255,255,255,0.13)",
      cardShadow: "rgba(0,0,0,0.45)",
      soft: "rgba(96,165,250,0.16)",
      figure: ["#dbeafe", "#60a5fa"],
      bar: ["#93c5fd", "#3b82f6"],
      tint: "96,165,250",
      markA: "#3b6fe6",
      markB: "#9cc0ff",
      word: "white",
      motif: "255,255,255",
      motifAlpha: 0.05,
    },
    bold: {
      dark: true,
      bg: ["#132862", "#1d3d92", "#2b55c4"],
      glowA: "rgba(125,170,255,0.30)",
      glowB: "rgba(6,14,44,0.40)",
      ...BOLD_INK,
      accent: "#ffffff",
      marker: "rgba(255,255,255,0.20)",
      cta: "#ffffff",
      ctaInk: "#1a3684",
      ctaShadow: "rgba(6,14,44,0.34)",
      card: "rgba(255,255,255,0.13)",
      cardBorder: "rgba(255,255,255,0.28)",
      cardShadow: "rgba(6,14,44,0.34)",
      soft: "rgba(255,255,255,0.16)",
      figure: ["#ffffff", "#dbeafe"],
      bar: ["#ffffff", "#bfdbfe"],
      tint: "255,255,255",
      markA: "#ffffff",
      markB: "rgba(255,255,255,0.72)",
      word: "white",
      motif: "255,255,255",
      motifAlpha: 0.09,
    },
  },
};

export const paletteFor = (brand: Brand, style: StyleId): Palette =>
  PALETTES[brand][style];

/** Each house's own colour, for the spots that show both at once. */
export const HOUSE = {
  irf: { solid: "#16a34a", bright: "#34d399", a: "#188038", b: "#1ea346" },
  bank: { solid: "#2f61d8", bright: "#7aa7ff", a: "#1c2267", b: "#1347a3" },
} as const;
