"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { findTickers } from "@/app/studio/ticker-actions";
import { PosterCanvas, usePhotos, usePosterKit } from "@/components/studio/PosterCanvas";
import { parseTickers, tickerName } from "@/lib/newsTickers";
import { parseFocus } from "@/lib/studio/article";
import { pricedTickers } from "@/lib/studio/chips";
import {
  azDate,
  azn,
  cheapestSpan,
  ratePct,
  topTerm,
} from "@/lib/studio/facts";
import { photoOf } from "@/lib/studio/paint";
import { renderPoster, type RenderReport } from "@/lib/studio/render";
import {
  BOTTOM_FIELDS,
  BRAND_NAMES,
  EMPTY_SLOT,
  TEMPLATES,
  TOP_FIELDS,
  buildSpec,
  firstTemplate,
  resetSlot,
  switchVariant,
  templatesFor,
  type FieldDef,
  type Slot,
} from "@/lib/studio/templates";
import { plainText } from "@/lib/studio/text";
import {
  FORMATS,
  MOTIFS,
  STYLES,
  formatById,
  type Brand,
  type FormatId,
  type MotifId,
  type StudioData,
  type StyleId,
  type TemplateId,
  type TickerFact,
} from "@/lib/studio/types";

// Reklam studiyası — İsmayıl's poster maker. Left: what the poster says and
// how it looks. Right: the poster itself, live, in the size it will be
// exported at, with every other size one tap away. Nothing is sent
// anywhere: the canvas is painted in the browser and leaves it only as a
// PNG he downloads, copies or hands to the share sheet.
//
// The draft is kept in this browser (localStorage) as CHOICES, not as
// text: the brand, template, look, a slogan index and only the fields he
// typed over. Rates and prices are re-read from the live data on every
// visit, so a reopened draft can't advertise last month's numbers.

type StudioState = {
  brand: Brand;
  template: TemplateId;
  style: StyleId;
  motif: MotifId;
  format: FormatId;
  /** Address printed on every poster; null = the host the studio runs on. */
  site: string | null;
  /** Per brand + template (see slotKey): variant, slogan, typed-over fields. */
  slots: Record<string, Slot>;
};

const STORAGE_KEY = "irf-poster-studio-v1";
const FORMAT_SLUG: Record<FormatId, string> = {
  story: "hekaye",
  portrait: "portret",
  square: "kvadrat",
  wide: "ufuqi",
};

/** Each brand has its own draft of a template, except where the template
 *  shows one text in either brand's colours: switching the brand must keep
 *  the news item on screen. */
const slotKey = (brand: Brand, template: TemplateId) =>
  TEMPLATES[template].ownTexts ? template : `${brand}:${template}`;

function initialState(data: StudioData): StudioState {
  return {
    brand: "bank",
    template: firstTemplate("bank", data),
    style: "light",
    motif: "mark",
    format: "story",
    site: null,
    slots: {},
  };
}

/** The studio opened on one news item, as the fund's poster. A draft of the
 *  same item is picked up where it was left. */
function openedOn(state: StudioState, newsId: string): StudioState {
  const key = slotKey("irf", "article");
  return {
    ...state,
    brand: "irf",
    template: "article",
    slots: {
      ...state.slots,
      [key]: switchVariant(TEMPLATES.article, state.slots[key] ?? EMPTY_SLOT, newsId),
    },
  };
}

/** A stored draft, trusted only as far as it still names things that exist. */
function reviveState(raw: unknown, data: StudioData): StudioState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const brand: Brand | null = r.brand === "irf" || r.brand === "bank" ? r.brand : null;
  if (!brand) return null;
  const tpl = TEMPLATES[r.template as TemplateId];
  const template =
    tpl && tpl.brands.includes(brand) && tpl.available(data)
      ? tpl.id
      : firstTemplate(brand, data);
  const slots: Record<string, Slot> = {};
  if (r.slots && typeof r.slots === "object") {
    for (const [key, value] of Object.entries(r.slots as Record<string, unknown>)) {
      if (!value || typeof value !== "object") continue;
      const s = value as Record<string, unknown>;
      // What was typed over a news item that is gone must not end up on
      // the one shown in its place.
      const own = TEMPLATES[key.split(":").pop() as TemplateId];
      if (
        own?.ownTexts &&
        !own.variants?.(data, brand)?.items.some((item) => item.id === s.variant)
      ) {
        continue;
      }
      const edits: Record<string, string> = {};
      if (s.edits && typeof s.edits === "object") {
        for (const [k, v] of Object.entries(s.edits as Record<string, unknown>)) {
          if (typeof v === "string") edits[k] = v.slice(0, 8000);
        }
      }
      slots[key] = {
        variant: typeof s.variant === "string" ? s.variant : null,
        idea: Number.isInteger(s.idea) ? (s.idea as number) : 0,
        edits,
      };
    }
  }
  return {
    brand,
    template,
    style: STYLES.some((s) => s.id === r.style) ? (r.style as StyleId) : "light",
    motif: MOTIFS.some((m) => m.id === r.motif) ? (r.motif as MotifId) : "mark",
    format: FORMATS.some((f) => f.id === r.format) ? (r.format as FormatId) : "story",
    site: typeof r.site === "string" ? r.site.slice(0, 80) : null,
    slots,
  };
}

// Class strings are spelled out per brand (Tailwind only ships classes it
// can read whole) — the studio wears the colour of the house being
// advertised, like the rest of the site.
const TONE = {
  irf: {
    label: "text-brand-green dark:text-emerald-400",
    solid: "bg-brand-green text-white hover:bg-brand-green-deep",
    on: "border-brand-green/50 bg-brand-green/10 text-brand-green-deep dark:border-emerald-400/50 dark:bg-emerald-400/10 dark:text-emerald-300",
    ring: "ring-brand-green dark:ring-emerald-400",
    focus: "focus:border-brand-green dark:focus:border-emerald-400",
    hover: "hover:border-brand-green/40 hover:text-brand-green dark:hover:text-emerald-400",
  },
  bank: {
    label: "text-bank-blue dark:text-blue-400",
    solid: "bg-bank-blue text-white hover:bg-bank-blue-deep",
    on: "border-bank-blue/50 bg-bank-blue/10 text-bank-blue-deep dark:border-blue-400/50 dark:bg-blue-400/10 dark:text-blue-300",
    ring: "ring-bank-blue dark:ring-blue-400",
    focus: "focus:border-bank-blue dark:focus:border-blue-400",
    hover: "hover:border-bank-blue/40 hover:text-bank-blue dark:hover:text-blue-400",
  },
} as const;

type Tone = (typeof TONE)[Brand];

const CHIP =
  "rounded-full border px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] transition";
const CHIP_OFF =
  "border-black/10 bg-white/80 text-black/55 dark:border-white/15 dark:bg-white/10 dark:text-white/60";
const CARD =
  "rounded-hero border border-black/10 bg-white/90 p-5 dark:border-white/10 dark:bg-white/10 sm:p-6";
const SECTION_LABEL =
  "text-[10px] font-semibold uppercase tracking-[0.18em] text-black/45 dark:text-white/50";

function Section({
  label,
  aside,
  children,
}: {
  label: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={CARD}>
      <div className="flex items-center justify-between gap-3">
        <h2 className={SECTION_LABEL}>{label}</h2>
        {aside}
      </div>
      <div className="mt-3.5">{children}</div>
    </section>
  );
}

function Field({
  def,
  value,
  edited,
  warning,
  tone,
  onChange,
  onRestore,
}: {
  def: FieldDef;
  value: string;
  edited: boolean;
  /** Something about the value that needs his attention. */
  warning?: string | null;
  tone: Tone;
  onChange: (value: string) => void;
  onRestore: () => void;
}) {
  const id = useId();
  // 16px on phones: iOS zooms the page into any input set smaller.
  const input = `w-full rounded-xl border border-black/10 bg-white px-3 py-2 text-base text-ink outline-none transition placeholder:text-black/30 dark:border-white/15 dark:bg-white/10 dark:text-white/90 sm:text-sm ${tone.focus}`;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label
          htmlFor={id}
          className="text-[11px] font-semibold text-black/55 dark:text-white/60"
        >
          {def.label}
        </label>
        {edited ? (
          <button
            type="button"
            onClick={onRestore}
            className={`text-[10px] font-semibold uppercase tracking-[0.12em] text-black/45 transition dark:text-white/50 ${tone.hover}`}
          >
            ↺ Canlı mətn
          </button>
        ) : null}
      </div>
      {def.multiline ? (
        <textarea
          id={id}
          value={value}
          rows={def.rows ?? 2}
          maxLength={def.maxLength ?? 400}
          onChange={(e) => onChange(e.target.value)}
          className={`mt-1 resize-y ${input}`}
        />
      ) : (
        <input
          id={id}
          value={value}
          maxLength={120}
          onChange={(e) => onChange(e.target.value)}
          className={`mt-1 ${input}`}
        />
      )}
      {warning ? (
        <p className="mt-1 text-[11px] leading-4 text-status-warn dark:text-amber-400">
          {warning}
        </p>
      ) : null}
      {def.hint ? (
        <p className="mt-1 text-[11px] leading-4 text-black/45 dark:text-white/50">
          {def.hint}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Which part of the picture has to stay in view. Every size crops it
 * differently, so instead of a crop per size there is one point to keep:
 * tap it on the picture, or nudge it with the arrow keys.
 */
function FocusPicker({
  url,
  value,
  onChange,
}: {
  url: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const point = parseFocus(value);
  const move = (x: number, y: number) => {
    const at = (n: number) => String(Math.round(Math.min(1, Math.max(0, n)) * 100) / 100);
    onChange(`${at(x)},${at(y)}`);
  };
  const STEP = 0.05;
  const nudges: Record<string, [number, number]> = {
    ArrowLeft: [-STEP, 0],
    ArrowRight: [STEP, 0],
    ArrowUp: [0, -STEP],
    ArrowDown: [0, STEP],
  };
  return (
    <button
      type="button"
      aria-label="Şəklin görünməli olan yeri. Ox düymələri ilə tərpət."
      onClick={(e) => {
        // A key press "clicks" the middle of the button — not a choice.
        if (e.detail === 0) return;
        const box = e.currentTarget.getBoundingClientRect();
        move((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
      }}
      onKeyDown={(e) => {
        const by = nudges[e.key];
        if (!by) return;
        e.preventDefault();
        move(point.x + by[0], point.y + by[1]);
      }}
      className="relative block w-fit max-w-full cursor-crosshair overflow-hidden rounded-2xl"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="" draggable={false} className="block max-h-44 w-auto max-w-full" />
      <span
        aria-hidden
        className="pointer-events-none absolute h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-white/20 shadow-[0_0_0_1.5px_rgba(0,0,0,0.45),0_4px_14px_rgba(0,0,0,0.35)]"
        style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
      />
    </button>
  );
}

function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking at once can cancel the download in Safari.
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function PosterStudio({
  data: loaded,
  openNews = null,
}: {
  data: StudioData;
  /** Open on this news item («Paylaş» on the dashboard's news card). */
  openNews?: string | null;
}) {
  const { assets, tick: kitTick, family } = usePosterKit();
  // Tickers typed here that the page didn't come with, once looked up.
  const [found, setFound] = useState<Record<string, TickerFact>>({});
  const data = useMemo(
    () => ({ ...loaded, tickers: { ...loaded.tickers, ...found } }),
    [loaded, found],
  );
  const [opened] = useState(() =>
    data.news.some((n) => n.id === openNews) ? openNews : null,
  );
  const [state, setState] = useState<StudioState>(() =>
    opened
      ? // The card it was tapped on is a dark plate more often than not, and
        // pictures melt best into a dark ground.
        openedOn({ ...initialState(data), style: "dark" }, opened)
      : initialState(data),
  );
  const [restored, setRestored] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const [canCopy, setCanCopy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [clipped, setClipped] = useState(false);
  const [stageInView, setStageInView] = useState(true);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const { brand, template, style, motif, format, site } = state;
  const tone = TONE[brand];
  const tpl = TEMPLATES[template];
  const fmt = formatById(format);
  const key = slotKey(brand, template);
  const slot = state.slots[key] ?? EMPTY_SLOT;

  const spec = useMemo(
    () => buildSpec(data, brand, template, { style, motif }, slot, site),
    [data, brand, template, style, motif, slot, site],
  );
  // The same poster with nothing typed over — what "↺ Canlı mətn" restores.
  const liveValues = useMemo(
    () =>
      buildSpec(data, brand, template, { style, motif }, { ...slot, edits: {} }, null)
        .values,
    [data, brand, template, style, motif, slot],
  );
  const ideas = useMemo(
    () => tpl.ideas(data, brand, slot.variant),
    [tpl, data, brand, slot.variant],
  );
  const variants = useMemo(() => tpl.variants?.(data, brand) ?? null, [tpl, data, brand]);
  const gallery = useMemo(
    () =>
      templatesFor(brand).map((t) => ({
        def: t,
        available: t.available(data),
        spec: buildSpec(data, brand, t.id, { style, motif }),
      })),
    [data, brand, style, motif],
  );

  // ── Tickers ────────────────────────────────────────────────────────────
  const typedTickers = parseTickers(spec.values.ticker);
  const unknown = typedTickers.filter((s) => !(s in data.tickers)).join(",");
  useEffect(() => {
    if (!unknown) return;
    // Waits for the typing to pause: "NV" on the way to "NVDA" is no ticker.
    const id = setTimeout(() => {
      findTickers(unknown).then(
        (facts) =>
          setFound((f) => ({ ...f, ...Object.fromEntries(facts.map((t) => [t.symbol, t])) })),
        (err) => console.error("[studio] ticker lookup failed:", err),
      );
    }, 700);
    return () => clearTimeout(id);
  }, [unknown]);
  const unpriced = typedTickers.filter((s) => s in data.tickers && data.tickers[s].price == null);

  // ── News pictures and logos ────────────────────────────────────────────
  const photoUrl = spec.values.photo ?? "";
  const { tick: photoTick } = usePhotos(
    [spec, ...gallery.map((g) => g.spec)].flatMap(({ values }) => [
      values.photo ?? "",
      ...pricedTickers(values.ticker, data).map((t) => t.logo ?? ""),
    ]),
  );
  const tick = kitTick + photoTick;
  // Not yet asked for (null) counts as loading: the effect asks right after.
  const photo = photoUrl ? (photoOf(photoUrl) ?? "loading") : null;
  const photoLoading = photo === "loading";
  const onReport = useCallback((r: RenderReport) => setClipped(r.clipped), []);

  // ── Draft persistence ──────────────────────────────────────────────────
  // Read once, after mount (the server render can't know the draft). A
  // later refresh of `data` must not re-read it: the stored copy trails
  // the screen by the save delay below and would undo the last keystrokes.
  const didRestore = useRef(false);
  useEffect(() => {
    if (didRestore.current) return;
    didRestore.current = true;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const revived = raw ? reviveState(JSON.parse(raw), data) : null;
      if (revived) setState(opened ? openedOn(revived, opened) : revived);
    } catch {
      // Private mode or a mangled draft: start fresh.
    }
    // The draft holds the choice from here on: a reload must not jump back
    // to the item the page was once opened on. A tick later, because Next
    // wraps replaceState in an effect that on a first load runs after this.
    if (opened) {
      setTimeout(() => window.history.replaceState(null, "", window.location.pathname), 0);
    }
    setRestored(true);
  }, [data, opened]);

  useEffect(() => {
    if (!restored) return;
    const id = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Not persisted — the session still works.
      }
    }, 400);
    return () => clearTimeout(id);
  }, [state, restored]);

  // ── Capabilities ───────────────────────────────────────────────────────
  useEffect(() => {
    try {
      const probe = new File([new Blob(["x"], { type: "image/png" })], "x.png", {
        type: "image/png",
      });
      setCanShare(
        typeof navigator.share === "function" &&
          typeof navigator.canShare === "function" &&
          navigator.canShare({ files: [probe] }),
      );
    } catch {
      setCanShare(false);
    }
    setCanCopy(
      typeof window.ClipboardItem !== "undefined" &&
        typeof navigator.clipboard?.write === "function",
    );
  }, []);

  // Typed text can need a glyph subset the page hasn't fetched yet (a
  // Cyrillic name, say). Asking for it here makes the browser load it;
  // the kit's "loadingdone" listener then repaints every canvas.
  const allText = useMemo(() => Object.values(spec.values).join(" "), [spec]);
  useEffect(() => {
    if (!family || !document.fonts) return;
    const id = setTimeout(() => {
      void document.fonts.load(`700 40px ${family}`, allText).catch(() => undefined);
    }, 250);
    return () => clearTimeout(id);
  }, [allText, family]);

  useEffect(() => {
    const node = stageRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => setStageInView(entry.isIntersecting),
      { threshold: 0.12 },
    );
    io.observe(node);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), 3800);
    return () => clearTimeout(id);
  }, [notice]);

  // ── Editing ────────────────────────────────────────────────────────────
  const patchSlot = useCallback((fn: (s: Slot) => Slot) => {
    setState((st) => {
      const k = slotKey(st.brand, st.template);
      return { ...st, slots: { ...st.slots, [k]: fn(st.slots[k] ?? EMPTY_SLOT) } };
    });
  }, []);

  const setField = (field: string, value: string) => {
    if (field === "url") {
      setState((st) => ({ ...st, site: value === data.host ? null : value }));
      return;
    }
    const live = liveValues[field] ?? "";
    patchSlot((s) => {
      const edits = { ...s.edits };
      // Typing the live text back is the same as never having edited it.
      if (value === live) delete edits[field];
      else edits[field] = value;
      // An edit belongs to the news item it was typed over, so "the newest"
      // becomes that item: tomorrow's news must not inherit it.
      const variant = tpl.ownTexts ? (s.variant ?? liveValues.article ?? null) : s.variant;
      return { ...s, variant, edits };
    });
  };

  const restoreField = (field: string) => {
    if (field === "url") {
      setState((st) => ({ ...st, site: null }));
      return;
    }
    patchSlot((s) => {
      const edits = { ...s.edits };
      delete edits[field];
      return { ...s, edits };
    });
  };

  const nextIdea = () => {
    if (ideas.length < 2) return;
    patchSlot((s) => {
      const edits = { ...s.edits };
      delete edits.headline;
      delete edits.sub;
      return { ...s, idea: (s.idea + 1) % ideas.length, edits };
    });
  };

  const pickVariant = (id: string) => patchSlot((s) => switchVariant(tpl, s, id));

  const pickBrand = (next: Brand) => {
    setState((st) => ({
      ...st,
      brand: next,
      template:
        TEMPLATES[st.template].brands.includes(next) &&
        TEMPLATES[st.template].available(data)
          ? st.template
          : firstTemplate(next, data),
    }));
  };

  const surprise = () => {
    const pool = templatesFor(brand).filter((t) => t.available(data));
    const others = pool.filter((t) => t.id !== template);
    const pickFrom = others.length > 0 ? others : pool;
    const next = pickFrom[Math.floor(Math.random() * pickFrom.length)];
    const nextStyle = STYLES[Math.floor(Math.random() * STYLES.length)].id;
    const nextMotif = MOTIFS[Math.floor(Math.random() * MOTIFS.length)].id;
    setState((st) => {
      const k = slotKey(st.brand, next.id);
      const prev = st.slots[k] ?? EMPTY_SLOT;
      const count = next.ideas(data, st.brand, prev.variant).length;
      const edits = { ...prev.edits };
      if (!next.ownTexts) {
        delete edits.headline;
        delete edits.sub;
      }
      return {
        ...st,
        template: next.id,
        style: nextStyle,
        motif: nextMotif,
        slots: {
          ...st.slots,
          [k]: { ...prev, idea: Math.floor(Math.random() * Math.max(1, count)), edits },
        },
      };
    });
  };

  // ── Export ─────────────────────────────────────────────────────────────
  // A news item is filed under its own day, everything else under today.
  const fileDay = spec.values.dateIso || data.asOfIso;
  const fileName = useCallback(
    (f: FormatId) => `${BRAND_NAMES[brand].slug}-${tpl.slug}-${FORMAT_SLUG[f]}-${fileDay}.png`,
    [brand, tpl.slug, fileDay],
  );

  // ONE off-screen canvas for every export. iOS Safari counts each
  // canvas ever created against a fixed memory budget and is slow to give
  // it back; a fresh 1080×1920 one per edit would exhaust it in a minute
  // of typing. toBlob snapshots the bitmap when called, so repainting the
  // same canvas for the next size right away is safe.
  const exportCanvas = useRef<HTMLCanvasElement | null>(null);
  const makeBlob = useCallback(
    (f: FormatId): Promise<Blob | null> => {
      const target = formatById(f);
      const canvas = (exportCanvas.current ??= document.createElement("canvas"));
      canvas.width = target.w;
      canvas.height = target.h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return Promise.resolve(null);
      renderPoster(ctx, spec, target, data, assets, 1);
      return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    },
    [spec, data, assets],
  );

  // The share sheet must open inside the tap's own task — iOS refuses it
  // once an await has let the gesture lapse. So the PNG of whatever is on
  // screen is prepared ahead of time, shortly after each change settles.
  const ready = useRef<{ make: typeof makeBlob; format: FormatId; blob: Blob } | null>(null);
  useEffect(() => {
    ready.current = null;
    let alive = true;
    const id = setTimeout(() => {
      void makeBlob(format).then((blob) => {
        if (alive && blob) ready.current = { make: makeBlob, format, blob };
      });
    }, 450);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [makeBlob, format, tick]);

  const currentBlob = async (): Promise<Blob | null> => {
    const r = ready.current;
    if (r && r.make === makeBlob && r.format === format) return r.blob;
    return makeBlob(format);
  };

  const run = async (work: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(true);
    try {
      const message = await work();
      if (message) setNotice(message);
    } catch (err) {
      console.error("[studio] export failed:", err);
      setNotice("Alınmadı — yenidən cəhd et.");
    } finally {
      setBusy(false);
    }
  };

  const download = () =>
    run(async () => {
      const blob = await currentBlob();
      if (!blob) return "Şəkil hazırlana bilmədi.";
      downloadBlob(blob, fileName(format));
      return `Yükləndi: ${fileName(format)}`;
    });

  const share = () =>
    run(async () => {
      const blob = await currentBlob();
      if (!blob) return "Şəkil hazırlana bilmədi.";
      const file = new File([blob], fileName(format), { type: "image/png" });
      try {
        await navigator.share({ files: [file], title: plainText(spec.values.headline ?? "") });
        return null;
      } catch (err) {
        // Closing the sheet is a decision, not a failure.
        if ((err as { name?: string }).name === "AbortError") return null;
        downloadBlob(blob, fileName(format));
        return "Paylaşmaq alınmadı — şəkil yükləndi.";
      }
    });

  const copy = () =>
    run(async () => {
      const blob = await currentBlob();
      if (!blob) return "Şəkil hazırlana bilmədi.";
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      return "Şəkil kopyalandı.";
    });

  const downloadAll = () =>
    run(async () => {
      for (const f of FORMATS) {
        const blob = await makeBlob(f.id);
        if (blob) downloadBlob(blob, fileName(f.id));
        // Browsers drop downloads fired in the same instant.
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
      return `${FORMATS.length} ölçü yükləndi.`;
    });

  // ── Live facts strip ───────────────────────────────────────────────────
  const facts = useMemo(() => {
    const out: string[] = [];
    const top = topTerm(data.deposit);
    if (top) out.push(`Depozit: illik ${ratePct(top.annualRatePct)}-dək`);
    const cheap = cheapestSpan(data.credit);
    if (cheap) out.push(`Kredit: ${ratePct(cheap.ratePct)}-dən`);
    if (data.bonds.length > 0) out.push(`İstiqraz: ${data.bonds.length} seriya`);
    if (data.fund) out.push(`1 pay = ${azn(data.fund.unitPrice)}`);
    if (data.liquidityPct != null) out.push(`Likvidlik: ${Math.round(data.liquidityPct)}%`);
    if (data.rewardAzn > 0) out.push(`Gündəlik mükafat: ${azn(data.rewardAzn)}`);
    return out;
  }, [data]);

  const fields: FieldDef[] = [
    ...(tpl.topFields ?? TOP_FIELDS),
    ...tpl.fields,
    ...BOTTOM_FIELDS,
  ];
  const isEdited = (field: string) =>
    field === "url" ? site != null : field in slot.edits;
  const dirty =
    Object.keys(slot.edits).length > 0 ||
    slot.idea !== 0 ||
    (slot.variant != null && !tpl.ownTexts);
  // The default variant names itself in the live values.
  const currentVariant =
    slot.variant ??
    liveValues.period ??
    liveValues.asset ??
    liveValues.series ??
    liveValues.article;
  const exporting = busy || photoLoading;
  const posterLabel = `${BRAND_NAMES[brand].label} — ${tpl.label}: ${plainText(spec.values.headline ?? "")}`;

  const outlineBtn = `inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-black/10 bg-white/80 px-4 py-2.5 text-sm font-semibold text-black/70 transition disabled:opacity-50 dark:border-white/15 dark:bg-white/10 dark:text-white/75 sm:flex-none ${tone.hover}`;
  // The main action owns a full row on phones; the rest share the next one.
  const solidBtn = `inline-flex basis-full items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 sm:flex-1 sm:basis-0 ${tone.solid}`;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.06fr)] lg:items-start lg:gap-6">
      {/* ── The poster ── */}
      <div ref={stageRef} className="lg:sticky lg:top-6 lg:order-last">
        <div className="rounded-hero border border-black/10 bg-white/90 p-4 dark:border-white/10 dark:bg-white/10 sm:p-5">
          <div className="flex items-baseline justify-between gap-3 px-1">
            <p
              className={`shrink-0 text-[10px] font-semibold uppercase tracking-[0.18em] ${tone.label}`}
            >
              {fmt.label} · {fmt.ratio}
            </p>
            <p className="num truncate text-[11px] text-black/45 dark:text-white/50">
              {fmt.w}×{fmt.h} px
              <span className="hidden sm:inline"> · {fmt.hint}</span>
            </p>
          </div>

          <div
            role="img"
            aria-label={posterLabel}
            className="mt-3 flex items-center justify-center rounded-3xl bg-black/5 p-3 dark:bg-black/30 sm:p-5"
          >
            <PosterCanvas
              spec={spec}
              format={format}
              data={data}
              assets={assets}
              tick={tick}
              pixelWidth={fmt.w}
              onReport={onReport}
              className="block h-auto max-h-[58vh] w-auto max-w-full rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.22)] lg:max-h-[calc(100vh-19rem)]"
            />
          </div>

          {/* Every size, live — the picker IS the campaign board. */}
          <div className="mt-3 grid grid-cols-4 gap-2">
            {FORMATS.map((f) => {
              const active = f.id === format;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setState((st) => ({ ...st, format: f.id }))}
                  className={`flex flex-col items-center gap-1.5 rounded-2xl border px-1.5 pb-2 pt-2.5 transition ${
                    active ? tone.on : `${CHIP_OFF} ${tone.hover}`
                  }`}
                >
                  <span className="flex h-14 items-center justify-center">
                    <PosterCanvas
                      spec={spec}
                      format={f.id}
                      data={data}
                      assets={assets}
                      tick={tick}
                      pixelWidth={f.id === "wide" ? 300 : 170}
                      className="block h-auto max-h-14 w-auto max-w-full rounded-[5px] shadow-sm"
                    />
                  </span>
                  <span className="text-[10px] font-semibold uppercase tracking-[0.1em]">
                    {f.label}
                  </span>
                </button>
              );
            })}
          </div>

          {clipped || photo === "failed" ? (
            <p className="mt-3 px-1 text-[12px] leading-5 text-status-warn dark:text-amber-400">
              {clipped
                ? "Mətn bu ölçüyə sığmadı, sonu «…» ilə kəsilib. Qısalt və ya başqa ölçü seç."
                : "Xəbərin şəkli açılmadı, poster şəkilsiz hazırlandı. Səhifəni yenilə."}
            </p>
          ) : null}

          <div className="mt-3 flex flex-wrap gap-2">
            {canShare ? (
              <button type="button" onClick={share} disabled={exporting} className={solidBtn}>
                Paylaş
              </button>
            ) : null}
            <button
              type="button"
              onClick={download}
              disabled={exporting}
              className={canShare ? outlineBtn : solidBtn}
            >
              PNG yüklə
            </button>
            {canCopy ? (
              <button type="button" onClick={copy} disabled={exporting} className={outlineBtn}>
                Kopyala
              </button>
            ) : null}
            <button
              type="button"
              onClick={downloadAll}
              disabled={exporting}
              className={outlineBtn}
            >
              Bütün ölçülər
            </button>
          </div>
          <p
            aria-live="polite"
            className="mt-2 min-h-[1.25rem] px-1 text-[12px] text-black/55 dark:text-white/60"
          >
            {notice}
          </p>
        </div>
      </div>

      {/* ── The controls ── */}
      <div className="flex min-w-0 flex-col gap-4 pb-28 lg:pb-0">
        <Section label="Brend">
          <div className="grid grid-cols-2 gap-2.5">
            {(["bank", "irf"] as const).map((b) => {
              const active = b === brand;
              return (
                <button
                  key={b}
                  type="button"
                  aria-pressed={active}
                  onClick={() => pickBrand(b)}
                  // Phones stack the mark over the name: side by side, half a
                  // 375px screen can't fit "İsmayılBank" untruncated.
                  className={`flex flex-col items-start gap-2 rounded-2xl border px-3.5 py-3 text-left transition sm:flex-row sm:items-center sm:gap-3 ${
                    active ? TONE[b].on : `${CHIP_OFF} ${TONE[b].hover}`
                  }`}
                >
                  <img
                    src={b === "bank" ? "/images/ismayilbank-mark.png" : "/images/irf-mark.png"}
                    alt=""
                    aria-hidden
                    className="h-7 w-7 shrink-0 dark:invert dark:hue-rotate-180"
                  />
                  <span className="min-w-0 max-w-full">
                    <span className="block truncate text-sm font-semibold tracking-[-0.01em]">
                      {b === "bank" ? "İsmayılBank" : "Rifah Fondu"}
                    </span>
                    <span className="block truncate text-[11px] opacity-70">
                      {b === "bank" ? "depozit, kredit, istiqraz" : "pay, portfel, gəlirlilik"}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </Section>

        <Section
          label="Şablon"
          aside={
            <button
              type="button"
              onClick={surprise}
              className={`${CHIP} ${CHIP_OFF} ${tone.hover} inline-flex items-center gap-1.5 !px-3 !py-1.5`}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden>
                <rect x="3" y="3" width="18" height="18" rx="4" stroke="currentColor" strokeWidth="2" />
                <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor" />
                <circle cx="15.5" cy="8.5" r="1.5" fill="currentColor" />
                <circle cx="12" cy="12" r="1.5" fill="currentColor" />
                <circle cx="8.5" cy="15.5" r="1.5" fill="currentColor" />
                <circle cx="15.5" cy="15.5" r="1.5" fill="currentColor" />
              </svg>
              Təsadüfi
            </button>
          }
        >
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
            {gallery.map(({ def, available, spec: thumb }) => {
              const active = def.id === template;
              return (
                <button
                  key={def.id}
                  type="button"
                  disabled={!available}
                  aria-pressed={active}
                  title={available ? def.blurb : "Canlı məlumat əlçatan deyil"}
                  onClick={() => setState((st) => ({ ...st, template: def.id }))}
                  className="group flex flex-col items-stretch gap-1.5 text-left disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span
                    className={`block overflow-hidden rounded-xl ring-offset-2 ring-offset-white transition dark:ring-offset-[#151a17] ${
                      active
                        ? `ring-2 ${tone.ring}`
                        : "ring-1 ring-black/10 group-hover:ring-black/25 dark:ring-white/15 dark:group-hover:ring-white/35"
                    }`}
                  >
                    <PosterCanvas
                      spec={thumb}
                      format="portrait"
                      data={data}
                      assets={assets}
                      tick={tick}
                      pixelWidth={216}
                      className="block h-auto w-full"
                    />
                  </span>
                  <span
                    className={`truncate text-[11px] font-semibold ${
                      active ? tone.label : "text-black/70 dark:text-white/75"
                    }`}
                  >
                    {def.label}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-[12px] text-black/50 dark:text-white/55">{tpl.blurb}.</p>
        </Section>

        <Section label="Görünüş">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-semibold text-black/55 dark:text-white/60">Üslub</p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {STYLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={s.id === style}
                    onClick={() => setState((st) => ({ ...st, style: s.id }))}
                    className={`${CHIP} ${s.id === style ? tone.on : `${CHIP_OFF} ${tone.hover}`}`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-black/55 dark:text-white/60">Fon naxışı</p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {MOTIFS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={m.id === motif}
                    onClick={() => setState((st) => ({ ...st, motif: m.id }))}
                    className={`${CHIP} ${m.id === motif ? tone.on : `${CHIP_OFF} ${tone.hover}`}`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Section>

        <Section
          label="Mətn"
          aside={
            dirty ? (
              <button
                type="button"
                onClick={() => patchSlot((s) => resetSlot(tpl, s))}
                className={`text-[10px] font-semibold uppercase tracking-[0.12em] text-black/45 transition dark:text-white/50 ${tone.hover}`}
              >
                Sıfırla
              </button>
            ) : null
          }
        >
          <div className="flex flex-col gap-3.5">
            {variants?.dropdown ? (
              <label className="block">
                <span className="text-[11px] font-semibold text-black/55 dark:text-white/60">
                  {variants.title}
                </span>
                <select
                  value={currentVariant}
                  onChange={(e) => pickVariant(e.target.value)}
                  className={`mt-1 w-full truncate rounded-xl border border-black/10 bg-white px-3 py-2 text-base text-ink outline-none transition dark:border-white/15 dark:bg-[#1a201c] dark:text-white/90 sm:text-sm ${tone.focus}`}
                >
                  {variants.items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : variants ? (
              <div>
                <p className="text-[11px] font-semibold text-black/55 dark:text-white/60">
                  {variants.title}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {variants.items.map((item) => {
                    const active = currentVariant === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => pickVariant(item.id)}
                        className={`${CHIP} ${active ? tone.on : `${CHIP_OFF} ${tone.hover}`}`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {liveValues.photo ? (
              <div>
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-[11px] font-semibold text-black/55 dark:text-white/60">
                    Şəkil
                  </p>
                  <button
                    type="button"
                    onClick={() => (photoUrl ? setField("photo", "") : restoreField("photo"))}
                    className={`text-[10px] font-semibold uppercase tracking-[0.12em] text-black/45 transition dark:text-white/50 ${tone.hover}`}
                  >
                    {photoUrl ? "Gizlət" : "Göstər"}
                  </button>
                </div>
                {photoUrl ? (
                  <div className="mt-1.5">
                    <FocusPicker
                      url={photoUrl}
                      value={spec.values.focus ?? ""}
                      onChange={(value) => setField("focus", value)}
                    />
                    <p className="mt-1.5 text-[11px] leading-4 text-black/45 dark:text-white/50">
                      Şəkil hər ölçüdə başqa cür kəsilir. Görünməli olan yerə toxun.
                    </p>
                  </div>
                ) : null}
              </div>
            ) : null}

            {ideas.length > 1 ? (
              <button
                type="button"
                onClick={nextIdea}
                className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${CHIP_OFF} ${tone.hover}`}
              >
                <span className="text-sm font-semibold normal-case tracking-normal">
                  Başqa şüar təklif et
                </span>
                <span className="num text-[11px] opacity-70">
                  {(slot.idea % ideas.length) + 1}/{ideas.length} ↻
                </span>
              </button>
            ) : null}

            {fields.map((def) => (
              <Field
                key={def.key}
                def={def}
                value={spec.values[def.key] ?? ""}
                edited={isEdited(def.key)}
                warning={
                  def.key === "ticker" && unpriced.length > 0
                    ? `${unpriced.map((s) => `«${tickerName(s)}»`).join(", ")} üçün qiymət tapılmadı, posterdə görünmür.`
                    : null
                }
                tone={tone}
                onChange={(value) => setField(def.key, value)}
                onRestore={() => restoreField(def.key)}
              />
            ))}
          </div>
        </Section>

        <Section label={`Canlı rəqəmlər · ${azDate(data.asOfIso)}`}>
          <div className="flex flex-wrap gap-1.5">
            {facts.map((f) => (
              <span
                key={f}
                className="num rounded-lg border border-black/10 bg-white/70 px-2.5 py-1.5 text-[12px] font-medium text-black/70 dark:border-white/10 dark:bg-white/5 dark:text-white/75"
              >
                {f}
              </span>
            ))}
          </div>
          <p className="mt-3 text-[12px] leading-5 text-black/50 dark:text-white/55">
            Posterdəki rəqəmlər saytın özündən götürülür və hər açılışda yenilənir. Əl ilə
            dəyişdiyin sahə belə qalır — «↺ Canlı mətn» onu geri qaytarır.
          </p>
        </Section>
      </div>

      {/* Phones: once the poster scrolls away, a live miniature stays in
          the corner — tap it to go back up. */}
      {!stageInView ? (
        <button
          type="button"
          onClick={() => stageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
          aria-label="Posterə qayıt"
          className="fixed bottom-[calc(env(safe-area-inset-bottom)+1rem)] right-4 z-40 overflow-hidden rounded-xl shadow-[0_12px_30px_rgba(0,0,0,0.3)] ring-1 ring-black/15 dark:ring-white/25 lg:hidden"
        >
          <PosterCanvas
            spec={spec}
            format={format}
            data={data}
            assets={assets}
            tick={tick}
            pixelWidth={format === "wide" ? 320 : 200}
            className={`block h-auto ${format === "wide" ? "w-36" : "w-[4.75rem]"}`}
          />
        </button>
      ) : null}
    </div>
  );
}
