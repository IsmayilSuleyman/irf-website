"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { BankProductTerms, ProductTerm } from "@/lib/bankTermsData";
import type { RatePolicyState } from "@/lib/bankRatePolicy";
import {
  DEFAULT_RATE_BOUNDS,
  DEFAULT_RATE_CURVE,
  PRODUCT_LABEL,
  RATE_STEPS,
  computeRates,
  groupTerms,
  ladderFromTerms,
  policyToPayload,
  snapshotFunding,
  snapshotLiquidityPct,
  termGroupLabel,
  validatePolicy,
  type LadderRow,
  type LiquiditySnapshot,
  type RateCurve,
  type RatePolicy,
  type RateProduct,
} from "@/lib/bankRates";
import { formatAzn, formatGroupedTrim } from "@/lib/portfolio";
import { formatBakuDateTime } from "@/lib/settingsChanges";
import {
  BTN_BLUE,
  CARD,
  CARD_TITLE,
  ERROR_TEXT,
  EYEBROW,
  HINT,
  INPUT,
  INSET,
  OK_TEXT,
} from "@/components/settings/ui";

// Tənzimləmələr → Faiz dərəcələri: the advertised deposit and credit rates
// that feed the calculators. Two modes:
//
//   Əl ilə     · the admin types each term's rate (as before);
//   Avtomatik  · the database prices both tables from the bank's liquidity
//                every night — see lib/bankRates for the rule. This card
//                only edits the rule's numbers and previews the outcome.
//
// The card reads: today's liquidity, then each product's table as tiles.
// Nothing is an input until "Düzəliş et" — the old panel was a wall of
// number boxes with a save button per column.

const PRODUCTS: RateProduct[] = ["credit", "deposit"];

const n2 = (n: number) => formatGroupedTrim(n, 2);
const pct = (n: number) => `${n2(n)}%`;

/** "2026-12-12" → "12.12.2026". */
function dayLabel(iso: string): string {
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}.${m}.${y}` : iso;
}

/** "12,5" or "12.5" → 12.5. Null unless a number with up to two decimals. */
function parseNum(text: string): number | null {
  const t = text.trim().replace(",", ".");
  return /^\d{1,3}(\.\d{1,2})?$/.test(t) ? Number(t) : null;
}

function parseMonths(text: string): number | null {
  const t = text.trim();
  return /^\d{1,3}$/.test(t) ? Number(t) : null;
}

/** "9–13%" — a table's lowest and highest rate. */
function spanLabel(terms: ProductTerm[]): string {
  const rates = terms.map((t) => t.annualRatePct);
  const lo = Math.min(...rates);
  const hi = Math.max(...rates);
  return lo === hi ? pct(lo) : `${n2(lo)}–${pct(hi)}`;
}

const sameRate = (a: number, b: number) =>
  Math.round(a * 100) === Math.round(b * 100);

function sameTable(a: ProductTerm[], b: ProductTerm[]): boolean {
  if (a.length !== b.length) return false;
  const x = [...a].sort((p, q) => p.termMonths - q.termMonths);
  const y = [...b].sort((p, q) => p.termMonths - q.termMonths);
  return x.every(
    (t, i) =>
      t.termMonths === y[i].termMonths && sameRate(t.annualRatePct, y[i].annualRatePct),
  );
}

/**
 * The rule as automatic mode would apply it. Stored and on: as stored.
 * Otherwise the stored bounds and curve (the defaults before the first
 * save) over the ladders today's hand-set tables imply — what switching it
 * on would start from.
 */
function workingPolicy(terms: BankProductTerms, stored: RatePolicy | null): RatePolicy {
  if (stored?.auto) return stored;
  const base: RatePolicy = stored ?? {
    auto: false,
    ...DEFAULT_RATE_CURVE,
    credit: { ...DEFAULT_RATE_BOUNDS.credit, ladder: [] },
    deposit: { ...DEFAULT_RATE_BOUNDS.deposit, ladder: [] },
  };
  return {
    ...base,
    credit: { ...base.credit, ladder: ladderFromTerms(terms.credit) },
    deposit: { ...base.deposit, ladder: ladderFromTerms(terms.deposit) },
  };
}

/** The tables at the two ends of the liquidity range. */
function extremes(policy: RatePolicy, key: RateProduct) {
  const low = computeRates(policy.fullLiquidityPct, policy[key], policy);
  const high = computeRates(policy.emptyLiquidityPct, policy[key], policy);
  return low && high ? { low, high } : null;
}

// ── The editor's draft ───────────────────────────────────────────────────

type Row = { id: number; months: string; value: string };

type Draft = {
  auto: boolean;
  empty: string;
  full: string;
  step: number;
  min: Record<RateProduct, string>;
  max: Record<RateProduct, string>;
  /** Automatic mode: each term's premium over the base rate. */
  ladder: Record<RateProduct, Row[]>;
  /** Manual mode: each term's rate. Kept apart so flipping the mode in
   *  the editor loses nothing typed. */
  table: Record<RateProduct, Row[]>;
};

/** What the draft would save — or why it cannot be saved yet. */
type Parsed =
  | { kind: "problem"; problem: string }
  | { kind: "auto"; problem: null; dirty: boolean; policy: RatePolicy }
  | {
      kind: "manual";
      problem: null;
      dirty: boolean;
      tables: Record<RateProduct, ProductTerm[]>;
    };

function readLadder(rows: Row[]): LadderRow[] | null {
  const out: LadderRow[] = [];
  for (const row of rows) {
    const termMonths = parseMonths(row.months);
    const premiumPct = parseNum(row.value);
    if (termMonths == null || premiumPct == null) return null;
    out.push({ termMonths, premiumPct });
  }
  return out;
}

/** The draft as a policy — or what is wrong with it, in words. */
function readPolicy(d: Draft): { policy: RatePolicy } | { error: string } {
  const empty = parseNum(d.empty);
  const full = parseNum(d.full);
  if (empty == null || full == null) {
    return { error: "Likvidlik aralığı: hər iki xanaya ədəd yazın (məs. 0 və 60)." };
  }
  const products = {} as Record<RateProduct, RatePolicy["credit"]>;
  for (const key of PRODUCTS) {
    const name = PRODUCT_LABEL[key];
    const minPct = parseNum(d.min[key]);
    const maxPct = parseNum(d.max[key]);
    if (minPct == null || maxPct == null) {
      return { error: `${name} həddi: hər iki xanaya ədəd yazın (məs. 9 və 18).` };
    }
    const ladder = readLadder(d.ladder[key]);
    if (!ladder) {
      return {
        error: `${name}: hər sətirdə müddət (tam ay) və əlavə (məs. 0 və ya 1,5) yazılmalıdır.`,
      };
    }
    products[key] = { minPct, maxPct, ladder };
  }
  const policy: RatePolicy = {
    auto: true,
    fullLiquidityPct: full,
    emptyLiquidityPct: empty,
    stepPct: d.step,
    credit: products.credit,
    deposit: products.deposit,
  };
  const problem = validatePolicy(policy);
  return problem ? { error: problem } : { policy };
}

/** A hand-set table from the draft — or what is wrong with it. */
function readTable(rows: Row[], name: string): { terms: ProductTerm[] } | { error: string } {
  if (rows.length === 0) return { error: `${name}: ən azı bir müddət olmalıdır.` };
  const terms: ProductTerm[] = [];
  const seen = new Set<number>();
  for (const row of rows) {
    const months = parseMonths(row.months);
    if (months == null || months < 1 || months > 120) {
      return { error: `${name}: müddət 1–120 ay aralığında tam ədəd olmalıdır.` };
    }
    const rate = parseNum(row.value);
    if (rate == null || rate > 100) {
      return {
        error: `${name}, ${months} ay: illik faiz 0–100 arasında, iki onluq rəqəmədək olmalıdır.`,
      };
    }
    if (seen.has(months)) {
      return { error: `${name}: eyni müddət (${months} ay) iki dəfə daxil edilib.` };
    }
    seen.add(months);
    terms.push({ termMonths: months, annualRatePct: rate });
  }
  return { terms: terms.sort((a, b) => a.termMonths - b.termMonths) };
}

/**
 * What one product's draft rule gives at a liquidity — term → rate. Lenient
 * (a half-typed row is skipped) so the preview keeps up while typing; the
 * save goes through readPolicy.
 */
function previewRates(d: Draft, key: RateProduct, liquidity: number): Map<number, number> | null {
  const empty = parseNum(d.empty);
  const full = parseNum(d.full);
  const minPct = parseNum(d.min[key]);
  const maxPct = parseNum(d.max[key]);
  if (empty == null || full == null || minPct == null || maxPct == null) return null;
  const ladder: LadderRow[] = [];
  for (const row of d.ladder[key]) {
    const termMonths = parseMonths(row.months);
    const premiumPct = parseNum(row.value);
    if (termMonths != null && premiumPct != null) ladder.push({ termMonths, premiumPct });
  }
  const curve: RateCurve = { fullLiquidityPct: full, emptyLiquidityPct: empty, stepPct: d.step };
  const rates = computeRates(liquidity, { minPct, maxPct, ladder }, curve);
  return rates ? new Map(rates.map((t) => [t.termMonths, t.annualRatePct])) : null;
}

async function postJson(
  url: string,
  body: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return { ok: true };
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    return { ok: false, error: json.error ?? "Yadda saxlanılmadı." };
  } catch {
    return { ok: false, error: "Yadda saxlanılmadı." };
  }
}

// ── Pieces ───────────────────────────────────────────────────────────────

const LABEL =
  "text-[10px] font-semibold uppercase tracking-[0.14em] text-black/45 dark:text-white/50";

const BTN_QUIET =
  "rounded-full border border-black/10 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-black/60 transition hover:border-black/25 hover:text-black/85 disabled:opacity-50 dark:border-white/15 dark:text-white/65 dark:hover:border-white/30 dark:hover:text-white/90";

const SEGMENTS =
  "grid gap-1 rounded-full border border-black/10 bg-black/[0.03] p-1 dark:border-white/15 dark:bg-white/5";
const SEGMENT =
  "rounded-full border px-3 py-1.5 text-[12px] font-semibold transition disabled:opacity-40";
const SEGMENT_ON =
  "border-bank-blue-ring bg-bank-blue-soft text-bank-blue dark:border-bank-blue/40 dark:bg-bank-blue/20 dark:text-blue-400";
const SEGMENT_OFF =
  "border-transparent text-black/55 hover:text-black/85 dark:text-white/60 dark:hover:text-white/90";

const FIELD = `${INPUT} px-2 text-right focus:border-bank-blue`;

/**
 * Today's liquidity and where it sits on the rule's range: at or below the
 * lower anchor the rates are at their highest, at or above the upper one at
 * their lowest, and they slide between.
 */
function LiquidityStrip({
  snapshot,
  curve,
  rule,
}: {
  snapshot: LiquiditySnapshot | null;
  curve: RateCurve;
  /**
   * "on": the rates follow this range. "would": they would in automatic
   * mode. "none": automatic mode is not available — just the figure.
   */
  rule: "on" | "would" | "none";
}) {
  if (!snapshot) {
    return (
      <div className={`${INSET} mt-4 px-4 py-3.5`}>
        <p className={LABEL}>Likvidlik nisbəti</p>
        <p className={`${HINT} mt-1`}>
          Gecə bank qeydi hələ yoxdur və ya oxunmadı — likvidlik məlum deyil.
        </p>
      </div>
    );
  }
  const liquidity = snapshotLiquidityPct(snapshot);
  const { fundingAzn, freeAzn } = snapshotFunding(snapshot);
  const empty = curve.emptyLiquidityPct;
  const full = curve.fullLiquidityPct;
  const marker = Math.max(0, Math.min(100, liquidity));

  return (
    <div
      className={`${INSET} mt-4 grid gap-x-8 gap-y-4 px-4 py-3.5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center`}
    >
      <div>
        <p className={LABEL}>Likvidlik nisbəti</p>
        <p className="num mt-1 text-2xl font-semibold tracking-tight text-ink dark:text-white/90">
          {pct(liquidity)}
        </p>
        <p className={`${HINT} num mt-0.5`}>
          Azad likvidlik {formatAzn(freeAzn)}
          <br />
          Cəlb olunmuş vəsait {formatAzn(fundingAzn)}
        </p>
      </div>

      <div className="min-w-0">
        <div
          className="relative h-2.5 rounded-full bg-black/[0.07] dark:bg-white/10"
          role="img"
          aria-label={
            rule === "none"
              ? `Likvidlik ${pct(liquidity)}`
              : `Likvidlik ${pct(liquidity)}; ${pct(empty)} və aşağıda ən yüksək, ${pct(full)} və yuxarıda ən aşağı dərəcələr`
          }
        >
          {rule === "none" ? (
            <span
              className="absolute inset-y-0 left-0 rounded-full bg-bank-blue/40"
              style={{ width: `${marker}%` }}
            />
          ) : (
            <>
              {/* Scarce end: the highest rates. */}
              {empty > 0 ? (
                <span
                  className="absolute inset-y-0 left-0 rounded-l-full bg-bank-blue"
                  style={{ width: `${empty}%` }}
                />
              ) : null}
              {/* Between the anchors the rates slide. */}
              <span
                className={`absolute inset-y-0 bg-gradient-to-r from-bank-blue to-bank-blue/15 ${
                  empty > 0 ? "" : "rounded-l-full"
                } ${full < 100 ? "" : "rounded-r-full"}`}
                style={{ left: `${empty}%`, width: `${full - empty}%` }}
              />
              {/* Plentiful end: the lowest rates. */}
              {full < 100 ? (
                <span
                  className="absolute inset-y-0 right-0 rounded-r-full bg-bank-blue/15"
                  style={{ width: `${100 - full}%` }}
                />
              ) : null}
            </>
          )}
          {/* Today. */}
          <span
            className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-bank-blue shadow-sm"
            style={{ left: `${marker}%` }}
          />
        </div>
        {rule === "none" ? null : (
          <div
            className={`${HINT} num mt-2 flex flex-wrap justify-between gap-x-4 gap-y-0.5`}
          >
            <span>
              {rule === "would" ? "Avtomatik rejimdə: " : ""}
              {pct(empty)} və aşağı — ən yüksək dərəcələr
            </span>
            <span>{pct(full)} və yuxarı — ən aşağı dərəcələr</span>
          </div>
        )}
        <p className={`${HINT} num mt-1`}>Gecə bank qeydi · {dayLabel(snapshot.date)}</p>
      </div>
    </div>
  );
}

/** One product's table as it is advertised today. */
function RateTiles({
  product,
  terms,
  note,
  bounds,
}: {
  product: RateProduct;
  terms: ProductTerm[];
  /** A line under the tiles (what the rule would do). */
  note: string | null;
  /** "9–18%" in automatic mode. */
  bounds: string | null;
}) {
  const groups = groupTerms(terms);
  return (
    <div className={`${INSET} px-4 py-3.5`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[13px] font-semibold text-ink dark:text-white/90">
          {PRODUCT_LABEL[product]}
        </p>
        {bounds ? (
          <p className="num text-[11px] text-black/45 dark:text-white/50">hədd {bounds}</p>
        ) : null}
      </div>
      {groups.length > 0 ? (
        <div className="mt-2.5 grid grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))] gap-2">
          {groups.map((g) => (
            <div
              key={g.fromMonths}
              className="rounded-xl border border-black/10 bg-white/70 px-3 py-2 dark:border-white/10 dark:bg-white/5"
            >
              <p className="num text-[11px] text-black/50 dark:text-white/55">
                {termGroupLabel(g)}
              </p>
              <p className="num mt-0.5 text-[15px] font-semibold text-ink dark:text-white/90">
                {pct(g.ratePct)}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <p className={`${HINT} mt-2`}>Heç bir müddət yoxdur.</p>
      )}
      {note ? <p className={`${HINT} num mt-2.5`}>{note}</p> : null}
    </div>
  );
}

/** A pair of numbers with a dash between — a bound, or the liquidity range. */
function RangeField({
  label,
  caption,
  low,
  high,
  onLow,
  onHigh,
}: {
  label: string;
  caption: string;
  low: string;
  high: string;
  onLow: (v: string) => void;
  onHigh: (v: string) => void;
}) {
  return (
    <div>
      <p className={LABEL}>{label}</p>
      <div className="mt-1.5 flex items-center gap-1.5">
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={low}
          onChange={(e) => onLow(e.target.value)}
          aria-label={`${label}: aşağı hədd, faizlə`}
          className={`${FIELD} w-14`}
        />
        <span className="text-black/40 dark:text-white/45">–</span>
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={high}
          onChange={(e) => onHigh(e.target.value)}
          aria-label={`${label}: yuxarı hədd, faizlə`}
          className={`${FIELD} w-14`}
        />
        <span className="text-sm text-black/55 dark:text-white/60">%</span>
      </div>
      <p className={`${HINT} mt-1`}>{caption}</p>
    </div>
  );
}

/**
 * One product's rows: term + premium (automatic) or term + rate (manual).
 * In automatic mode each row shows what the rule gives today.
 */
function RowsEditor({
  product,
  auto,
  rows,
  onChange,
  onAdd,
  onRemove,
  today,
  current,
  summary,
}: {
  product: RateProduct;
  auto: boolean;
  rows: Row[];
  onChange: (id: number, field: "months" | "value", value: string) => void;
  onAdd: () => void;
  onRemove: (id: number) => void;
  /** Automatic mode: term → the rate the draft rule gives today. */
  today: Map<number, number> | null;
  /** Term → the rate advertised now. */
  current: Map<number, number>;
  /** A line under the title — the rule's two extremes. */
  summary: string | null;
}) {
  const name = PRODUCT_LABEL[product];
  return (
    <div className={`${INSET} px-3 py-3.5 sm:px-4`}>
      <p className="text-[13px] font-semibold text-ink dark:text-white/90">{name}</p>
      {summary ? <p className={`${HINT} num mt-0.5`}>{summary}</p> : null}

      <div className="mt-3 grid grid-cols-[4.25rem_4.75rem_minmax(0,1fr)_1.5rem] items-center gap-x-1.5 gap-y-1.5">
        <span className={LABEL}>Müddət</span>
        <span className={LABEL}>{auto ? "Əlavə" : "İllik faiz"}</span>
        <span className={`${LABEL} text-right`}>{auto ? "Bu gün" : ""}</span>
        <span />

        {rows.map((row) => {
          const months = parseMonths(row.months);
          const rate = auto && months != null ? today?.get(months) : undefined;
          const now = months != null ? current.get(months) : undefined;
          return (
            <div key={row.id} className="contents">
              <span className="flex items-center gap-1">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={row.months}
                  onChange={(e) => onChange(row.id, "months", e.target.value)}
                  aria-label={`${name}: müddət, ay`}
                  className={`${FIELD} w-11`}
                />
                <span className="text-[11px] text-black/45 dark:text-white/50">ay</span>
              </span>
              <span className="flex items-center gap-1">
                <input
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={row.value}
                  onChange={(e) => onChange(row.id, "value", e.target.value)}
                  aria-label={auto ? `${name}: müddət əlavəsi, faiz bəndi` : `${name}: illik faiz`}
                  className={`${FIELD} w-14`}
                />
                <span className="text-[11px] text-black/45 dark:text-white/50">%</span>
              </span>
              <span className="num min-w-0 text-right leading-tight">
                {auto ? (
                  rate != null ? (
                    <>
                      <span className="text-[13px] font-semibold text-ink dark:text-white/90">
                        {pct(rate)}
                      </span>
                      {now != null && !sameRate(now, rate) ? (
                        <span className="block text-[10px] text-black/45 dark:text-white/50">
                          indi {pct(now)}
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <span className="text-[13px] text-black/35 dark:text-white/40">—</span>
                  )
                ) : now != null && parseNum(row.value) != null && !sameRate(now, parseNum(row.value) as number) ? (
                  <span className="text-[10px] text-black/45 dark:text-white/50">
                    indi {pct(now)}
                  </span>
                ) : null}
              </span>
              <button
                type="button"
                onClick={() => onRemove(row.id)}
                aria-label={`${name}: ${row.months || "boş"} ay sətrini sil`}
                className="rounded-lg py-1 text-sm text-black/40 transition hover:text-brand-red dark:text-white/45 dark:hover:text-red-400"
              >
                ✕
              </button>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onAdd}
        className="mt-3 w-full rounded-lg border border-dashed border-black/15 py-1.5 text-[12px] font-semibold text-bank-blue transition hover:border-bank-blue/50 dark:border-white/15 dark:text-blue-400 dark:hover:border-blue-400/50"
      >
        + Müddət əlavə et
      </button>
    </div>
  );
}

// ── The card ─────────────────────────────────────────────────────────────

export function RatesCard({
  terms,
  rates,
}: {
  /** Both tables as they are advertised now. */
  terms: BankProductTerms;
  /** The stored rule, when it last priced, and the snapshot it reads. */
  rates: RatePolicyState;
}) {
  const router = useRouter();
  const stored = rates.policy;
  const storedAuto = stored?.auto === true;
  // Automatic mode needs its table in the database (the dynamic_bank_rates
  // migration); until then the card is the manual editor it always was.
  const autoAvailable = rates.status === "ready";
  const working = useMemo(() => workingPolicy(terms, stored), [terms, stored]);
  const liquidity = rates.snapshot ? snapshotLiquidityPct(rates.snapshot) : null;

  const nextId = useRef(1);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = () => {
    const rows = (pairs: [number, number][]): Row[] =>
      pairs.map(([months, value]) => ({
        id: nextId.current++,
        months: String(months),
        value: n2(value),
      }));
    const table = (list: ProductTerm[]) =>
      rows(
        [...list]
          .sort((a, b) => a.termMonths - b.termMonths)
          .map((t) => [t.termMonths, t.annualRatePct]),
      );
    const ladder = (list: LadderRow[]) => rows(list.map((r) => [r.termMonths, r.premiumPct]));
    setDraft({
      auto: storedAuto,
      empty: n2(working.emptyLiquidityPct),
      full: n2(working.fullLiquidityPct),
      step: working.stepPct,
      min: { credit: n2(working.credit.minPct), deposit: n2(working.deposit.minPct) },
      max: { credit: n2(working.credit.maxPct), deposit: n2(working.deposit.maxPct) },
      ladder: { credit: ladder(working.credit.ladder), deposit: ladder(working.deposit.ladder) },
      table: { credit: table(terms.credit), deposit: table(terms.deposit) },
    });
    setMsg(null);
    setError(null);
  };

  const edit = (change: (d: Draft) => Draft) => {
    setDraft((d) => (d ? change(d) : d));
    setError(null);
  };
  const rowsKey = (d: Draft) => (d.auto ? "ladder" : "table");
  const changeRow = (key: RateProduct) => (id: number, field: "months" | "value", value: string) =>
    edit((d) => {
      const k = rowsKey(d);
      return {
        ...d,
        [k]: {
          ...d[k],
          [key]: d[k][key].map((r) => (r.id === id ? { ...r, [field]: value } : r)),
        },
      };
    });
  const addRow = (key: RateProduct) => () =>
    edit((d) => {
      const k = rowsKey(d);
      return {
        ...d,
        [k]: { ...d[k], [key]: [...d[k][key], { id: nextId.current++, months: "", value: "" }] },
      };
    });
  const removeRow = (key: RateProduct) => (id: number) =>
    edit((d) => {
      const k = rowsKey(d);
      return { ...d, [k]: { ...d[k], [key]: d[k][key].filter((r) => r.id !== id) } };
    });

  const parsed = useMemo<Parsed | null>(() => {
    if (!draft) return null;
    if (draft.auto) {
      const p = readPolicy(draft);
      if ("error" in p) return { kind: "problem", problem: p.error };
      const dirty =
        !storedAuto ||
        !stored ||
        JSON.stringify(policyToPayload(p.policy)) !==
          JSON.stringify(policyToPayload({ ...stored, auto: true }));
      return { kind: "auto", problem: null, dirty, policy: p.policy };
    }
    const tables = {} as Record<RateProduct, ProductTerm[]>;
    for (const key of PRODUCTS) {
      const t = readTable(draft.table[key], PRODUCT_LABEL[key]);
      if ("error" in t) return { kind: "problem", problem: t.error };
      tables[key] = t.terms;
    }
    const dirty = storedAuto || PRODUCTS.some((key) => !sameTable(tables[key], terms[key]));
    return { kind: "manual", problem: null, dirty, tables };
  }, [draft, stored, storedAuto, terms]);

  // Hand-set rates are not held to the automatic bounds; say so when one
  // leaves them, so it is a choice and not a slip.
  const outside = useMemo(() => {
    if (!draft || parsed?.kind !== "manual") return null;
    for (const key of PRODUCTS) {
      const { minPct, maxPct } = working[key];
      const off = parsed.tables[key].find(
        (t) => t.annualRatePct < minPct || t.annualRatePct > maxPct,
      );
      if (off) {
        return `Qeyd: ${PRODUCT_LABEL[key].toLowerCase()} üçün ${pct(off.annualRatePct)} avtomatik rejimin həddindən (${n2(minPct)}–${pct(maxPct)}) kənardır. Əl ilə rejimdə bu hədd tətbiq olunmur.`;
      }
    }
    return null;
  }, [draft, parsed, working]);

  const finish = (message: string) => {
    setDraft(null);
    setMsg(message);
    router.refresh();
  };

  const save = async () => {
    if (!draft || !parsed || parsed.kind === "problem" || !parsed.dirty || busy) return;
    setBusy(true);
    setMsg(null);
    setError(null);
    try {
      if (parsed.kind === "auto") {
        const res = await postJson("/api/admin/bank-rate-policy", { policy: parsed.policy });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        finish("Yadda saxlanıldı — dərəcələr likvidliyə görə hesablandı.");
        return;
      }
      // Manual. The database refuses hand edits while automatic mode is on,
      // so that goes off first — with the rest of the rule left as stored.
      if (storedAuto && stored) {
        const res = await postJson("/api/admin/bank-rate-policy", {
          policy: { ...stored, auto: false },
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
      }
      for (const key of PRODUCTS) {
        if (sameTable(parsed.tables[key], terms[key])) continue;
        const res = await postJson("/api/admin/bank-terms", {
          product: key,
          terms: parsed.tables[key],
        });
        if (!res.ok) {
          setError(`${PRODUCT_LABEL[key]}: ${res.error}`);
          // An earlier step may have gone through: show what is stored now.
          router.refresh();
          return;
        }
      }
      finish("Yadda saxlanıldı — kalkulyator yeniləndi.");
    } finally {
      setBusy(false);
    }
  };

  const current = useMemo(
    () =>
      ({
        credit: new Map(terms.credit.map((t) => [t.termMonths, t.annualRatePct])),
        deposit: new Map(terms.deposit.map((t) => [t.termMonths, t.annualRatePct])),
      }) satisfies Record<RateProduct, Map<number, number>>,
    [terms],
  );

  // The strip follows the draft's range while the rule is being edited.
  const curve: RateCurve = useMemo(() => {
    if (draft?.auto) {
      const empty = parseNum(draft.empty);
      const full = parseNum(draft.full);
      if (empty != null && full != null && empty < full && full <= 100) {
        return { emptyLiquidityPct: empty, fullLiquidityPct: full, stepPct: draft.step };
      }
    }
    return working;
  }, [draft, working]);

  const title = storedAuto
    ? "Avtomatik — likvidliyə görə"
    : "Əl ilə təyin olunur";

  return (
    <div className={CARD}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className={EYEBROW}>Faiz dərəcələri</p>
          <p className={CARD_TITLE}>{title}</p>
        </div>
        {!draft ? (
          <button type="button" onClick={open} className={`${BTN_QUIET} shrink-0`}>
            Düzəliş et
          </button>
        ) : null}
      </div>

      {rates.pricingStale ? (
        <p
          className="mt-3 rounded-xl border border-status-late/30 bg-status-late-soft px-3.5 py-2.5 text-xs leading-5 text-status-late dark:border-rose-400/30 dark:bg-status-late/20 dark:text-rose-400"
          role="alert"
        >
          Dərəcələr 2 gündən çoxdur yenidən hesablanmır — gecə bank qeydi işləmir.
          {rates.pricedAt ? ` Son hesablama: ${formatBakuDateTime(rates.pricedAt)}.` : ""} Dərəcələr
          son vəziyyətində qalıb.
        </p>
      ) : null}

      <LiquidityStrip
        snapshot={rates.snapshot}
        curve={curve}
        rule={
          (draft ? draft.auto : storedAuto) ? "on" : autoAvailable ? "would" : "none"
        }
      />

      {!draft ? (
        <>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {PRODUCTS.map((key) => {
              const ends = extremes(working, key);
              const todays =
                liquidity != null ? computeRates(liquidity, working[key], working) : null;
              const note = storedAuto
                ? ends
                  ? `Likvidlik bol olanda ${spanLabel(ends.low)}, az olanda ${spanLabel(ends.high)}`
                  : null
                : autoAvailable && todays && todays.length > 0
                  ? `Avtomatik rejimdə bu gün ${spanLabel(todays)} olardı`
                  : null;
              return (
                <RateTiles
                  key={key}
                  product={key}
                  terms={terms[key]}
                  note={note}
                  bounds={
                    storedAuto ? `${n2(working[key].minPct)}–${pct(working[key].maxPct)}` : null
                  }
                />
              );
            })}
          </div>
          {msg ? <p className={`${OK_TEXT} mt-3`}>{msg}</p> : null}
        </>
      ) : (
        <div className="mt-5 border-t border-black/5 pt-5 dark:border-white/10">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className={LABEL}>Rejim</p>
            <div className={`${SEGMENTS} w-full max-w-xs grid-cols-2`} role="group" aria-label="Rejim">
              {([false, true] as const).map((auto) => (
                <button
                  key={String(auto)}
                  type="button"
                  aria-pressed={draft.auto === auto}
                  disabled={auto && !autoAvailable}
                  onClick={() => edit((d) => ({ ...d, auto }))}
                  className={`${SEGMENT} ${draft.auto === auto ? SEGMENT_ON : SEGMENT_OFF}`}
                >
                  {auto ? "Avtomatik" : "Əl ilə"}
                </button>
              ))}
            </div>
          </div>
          {!autoAvailable ? (
            <p className={`${HINT} mt-2`}>
              {rates.status === "pending"
                ? "Avtomatik rejim hələ qoşulmayıb — baza yenilənəndən sonra işə düşəcək."
                : "Avtomatik rejimin vəziyyəti oxunmadı — səhifəni yeniləyin."}
            </p>
          ) : null}

          {draft.auto ? (
            <div className="mt-5 grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
              {PRODUCTS.map((key) => (
                <RangeField
                  key={key}
                  label={`${PRODUCT_LABEL[key]} həddi`}
                  caption="ən aşağı və ən yüksək illik faiz"
                  low={draft.min[key]}
                  high={draft.max[key]}
                  onLow={(v) => edit((d) => ({ ...d, min: { ...d.min, [key]: v } }))}
                  onHigh={(v) => edit((d) => ({ ...d, max: { ...d.max, [key]: v } }))}
                />
              ))}
              <RangeField
                label="Likvidlik aralığı"
                caption="aşağı hədd — ən yüksək, yuxarı hədd — ən aşağı faiz"
                low={draft.empty}
                high={draft.full}
                onLow={(v) => edit((d) => ({ ...d, empty: v }))}
                onHigh={(v) => edit((d) => ({ ...d, full: v }))}
              />
              <div>
                <p className={LABEL}>Addım</p>
                <div
                  className={`${SEGMENTS} mt-1.5 w-fit grid-cols-3`}
                  role="group"
                  aria-label="Addım, faiz bəndi"
                >
                  {RATE_STEPS.map((step) => (
                    <button
                      key={step}
                      type="button"
                      aria-pressed={draft.step === step}
                      onClick={() => edit((d) => ({ ...d, step }))}
                      className={`${SEGMENT} num ${draft.step === step ? SEGMENT_ON : SEGMENT_OFF}`}
                    >
                      {n2(step)}
                    </button>
                  ))}
                </div>
                <p className={`${HINT} mt-1`}>dərəcələr neçə faiz bəndi ilə dəyişir</p>
              </div>
            </div>
          ) : null}

          <div className="mt-5 grid items-start gap-4 md:grid-cols-2">
            {PRODUCTS.map((key) => {
              let summary: string | null = null;
              let today: Map<number, number> | null = null;
              if (draft.auto) {
                const empty = parseNum(draft.empty);
                const full = parseNum(draft.full);
                const low = full != null ? previewRates(draft, key, full) : null;
                const high = empty != null ? previewRates(draft, key, empty) : null;
                if (low && high && low.size > 0) {
                  const span = (m: Map<number, number>) =>
                    spanLabel([...m].map(([termMonths, annualRatePct]) => ({ termMonths, annualRatePct })));
                  summary = `Bol likvidlikdə ${span(low)} · az likvidlikdə ${span(high)}`;
                }
                today = liquidity != null ? previewRates(draft, key, liquidity) : null;
              }
              return (
                <RowsEditor
                  key={key}
                  product={key}
                  auto={draft.auto}
                  rows={draft.auto ? draft.ladder[key] : draft.table[key]}
                  onChange={changeRow(key)}
                  onAdd={addRow(key)}
                  onRemove={removeRow(key)}
                  today={today}
                  current={current[key]}
                  summary={summary}
                />
              );
            })}
          </div>

          {draft.auto ? (
            <p className={`${HINT} mt-3`}>
              Əlavə — müddətin ən ucuz müddətdən neçə faiz bəndi baha olduğudur; likvidlik
              dəyişəndə bütün müddətlər birlikdə qalxıb-enir.
            </p>
          ) : null}
          {outside ? <p className={`${HINT} mt-3`}>{outside}</p> : null}
          {parsed?.problem ? <p className={`${ERROR_TEXT} mt-3`}>{parsed.problem}</p> : null}
          {error ? <p className={`${ERROR_TEXT} mt-3`}>{error}</p> : null}

          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setError(null);
              }}
              disabled={busy}
              className={BTN_QUIET}
            >
              Ləğv et
            </button>
            <button
              type="button"
              onClick={save}
              disabled={busy || !parsed || parsed.kind === "problem" || !parsed.dirty}
              className={BTN_BLUE}
            >
              {busy ? "Saxlanılır..." : "Yadda saxla"}
            </button>
          </div>
        </div>
      )}

      <ul className={`${HINT} mt-4 space-y-1`}>
        <li>
          · Bunlar kalkulyatorda göstərilən təklif şərtləridir — açıq depozit və kreditlərin
          faizinə toxunmur.
        </li>
        {storedAuto || draft?.auto ? (
          <>
            <li>
              · Likvidlik nisbəti = (depozitlər + istiqraz vəsaiti − kreditlər) ÷ (depozitlər +
              istiqraz vəsaiti). Nisbət aşağı düşdükcə kredit də, depozit də bahalaşır.
            </li>
            <li>
              · Dərəcələr hər gecə bank qeydi yazılanda yenidən hesablanır; dəyişəndə Tarixçəyə
              düşür.
            </li>
          </>
        ) : null}
      </ul>
    </div>
  );
}
