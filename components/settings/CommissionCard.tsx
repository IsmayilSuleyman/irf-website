"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { formatGrouped, formatGroupedTrim, NBSP } from "@/lib/portfolio";
import {
  COMMISSION_MAX_PCT,
  commissionFromPct,
  commissionToPct,
  parseCommissionPct,
} from "@/lib/priceMath";
import {
  BTN_GREEN,
  CARD,
  CARD_TITLE,
  ERROR_TEXT,
  EYEBROW,
  HINT,
  INPUT,
  INSET,
  OK_TEXT,
} from "@/components/settings/ui";

// Tənzimləmələr → Komissiya: the one percentage the fund adds when it
// sells a pay and takes off when it buys one back (fund_config.commission).
// The table shows what the two fund prices become at today's unit price,
// rounded the way the database rounds them (four decimals, see quote()).

const pctLabel = (pct: number) => `${formatGroupedTrim(pct, 2)}%`;
const price = (n: number) => `${formatGrouped(n, 4)}${NBSP}₼`;

/**
 * unit × (1 + side × commission) to four decimals — market_status's
 * round(unit_price * (1 ± commission), 4). Done in whole ten-thousandths,
 * so an exact half never lands on the wrong side the way it can in floats.
 */
function quote(unitPrice: number, commission: number, side: 1 | 0 | -1): number {
  const unit = Math.round(unitPrice * 10_000);
  const c = Math.round(commission * 10_000);
  return Math.floor((unit * (10_000 + side * c) + 5_000) / 10_000) / 10_000;
}

const ROWS: { label: string; note: string; side: 1 | 0 | -1 }[] = [
  { label: "Alış", note: "Fonddan almaq", side: 1 },
  { label: "Hazırki", note: "pay qiyməti", side: 0 },
  { label: "Satış", note: "Fonda satmaq", side: -1 },
];

export function CommissionCard({
  commission,
  unitPrice,
}: {
  /** The stored fraction, e.g. 0.03 — null when it could not be read. */
  commission: number | null;
  /** The bazar's current unit price in AZN (0 while the fund is not set up). */
  unitPrice: number;
}) {
  const router = useRouter();
  const currentPct = commission == null ? null : commissionToPct(commission);
  const [value, setValue] = useState(() =>
    currentPct == null ? "" : formatGroupedTrim(currentPct, 2),
  );
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const parsed = parseCommissionPct(value);
  const nextPct = "pct" in parsed ? parsed.pct : null;
  const changed = nextPct != null && nextPct !== currentPct;
  const next = changed ? commissionFromPct(nextPct) : null;
  // Say what is wrong with the typed value as it is typed — the save
  // button stays off until it reads as a percentage.
  const typingError =
    value.trim() !== "" && "error" in parsed ? parsed.error : null;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (nextPct == null || !changed || busy) return;

    setBusy(true);
    setMsg(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/commission", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commissionPct: nextPct }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error ?? "Yadda saxlanılmadı.");
        return;
      }
      setValue(formatGroupedTrim(nextPct, 2));
      setMsg(`Yadda saxlanıldı — komissiya indi ${pctLabel(nextPct)}.`);
      router.refresh();
    } catch {
      setError("Yadda saxlanılmadı.");
    } finally {
      setBusy(false);
    }
  };

  // The price table needs both the stored commission and a unit price.
  const table =
    commission != null && currentPct != null && unitPrice > 0
      ? { commission, currentPct }
      : null;
  const shownError = error ?? typingError;

  return (
    <form onSubmit={save} className={CARD}>
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <p className={EYEBROW}>Pay komissiyası</p>
          <p className={CARD_TITLE}>
            {currentPct == null
              ? "Hazırkı komissiya oxunmadı"
              : `Hazırda ${pctLabel(currentPct)}`}
          </p>

          <label className="mt-4 flex flex-col gap-1.5">
            <span className="text-[10px] uppercase tracking-[0.18em] text-black/45 dark:text-white/50">
              Yeni komissiya
            </span>
            <span className="flex items-center gap-2">
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={value}
                onChange={(e) => {
                  setValue(e.target.value);
                  setMsg(null);
                  setError(null);
                }}
                aria-label="Komissiya, faizlə"
                aria-invalid={typingError != null}
                className={`${INPUT} w-24 focus:border-brand-green`}
              />
              <span className="text-sm text-black/55 dark:text-white/60">%</span>
            </span>
          </label>

          {msg ? <p className={`${OK_TEXT} mt-2`}>{msg}</p> : null}
          {shownError ? (
            <p className={`${ERROR_TEXT} mt-2`}>{shownError}</p>
          ) : null}

          <button
            type="submit"
            disabled={busy || !changed}
            className={`${BTN_GREEN} mt-4`}
          >
            {busy ? "Saxlanılır..." : "Yadda saxla"}
          </button>
        </div>

        {table ? (
          <div className={`${INSET} self-start px-4 py-3.5`}>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[10px] uppercase tracking-[0.14em] text-black/45 dark:text-white/50">
                  <th className="pb-2 text-left font-semibold">1 pay</th>
                  <th className="pb-2 text-right font-semibold">
                    Hazırda · {pctLabel(table.currentPct)}
                  </th>
                  {next != null && nextPct != null ? (
                    <th className="pb-2 text-right font-semibold text-brand-green dark:text-emerald-400">
                      Yeni · {pctLabel(nextPct)}
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {ROWS.map((r) => (
                  <tr
                    key={r.label}
                    className="border-t border-black/5 dark:border-white/10"
                  >
                    <td className="py-2 pr-2">
                      <span className="text-ink dark:text-white/90">{r.label}</span>
                      <span className="ml-1.5 hidden text-[11px] text-black/45 dark:text-white/50 sm:inline">
                        {r.note}
                      </span>
                    </td>
                    <td className="num py-2 text-right text-black/70 dark:text-white/75">
                      {price(quote(unitPrice, table.commission, r.side))}
                    </td>
                    {next != null ? (
                      <td className="num py-2 text-right font-semibold text-ink dark:text-white/90">
                        {price(quote(unitPrice, next, r.side))}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      <ul className={`${HINT} mt-4 space-y-1`}>
        <li>
          · Bir faiz hər iki tərəfə işləyir: Fond payı pay qiymətindən bu qədər
          baha satır və bu qədər ucuz geri alır.
        </li>
        <li>
          · Dəyişiklik növbəti sifarişdən qüvvəyə minir; artıq uyğunlaşmış
          əqdlər öz qiymətində qalır.
        </li>
        <li>· Ən çoxu {COMMISSION_MAX_PCT}%, iki onluq rəqəmədək (məs. 2,5).</li>
      </ul>
    </form>
  );
}
