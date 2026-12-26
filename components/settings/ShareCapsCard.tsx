"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { formatGroupedTrim, formatUnits } from "@/lib/portfolio";
import {
  capRoom,
  parseShareCaps,
  type ShareCaps,
  type ShareCapsState,
} from "@/lib/shareCaps";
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

// Tənzimləmələr → Pay limitləri: how much of the fund everyone except
// İsmayıl may own together, and the external members' slice of it. The two
// percentages are the inputs; his own floor is what they leave, and the
// table says what all three come to in shares, next to what is held now.
// See lib/shareCaps for the rule and the migration for who enforces it.

const pct = (n: number) => `${formatGroupedTrim(n, 2)}%`;
const typed = (n: number) => formatGroupedTrim(n, 2);

export function ShareCapsCard({ state }: { state: ShareCapsState }) {
  if (state.caps) return <CapsForm caps={state.caps} />;
  const pending = state.status === "pending";
  return (
    <div className={CARD}>
      <p className={EYEBROW}>Pay limitləri</p>
      <p className={CARD_TITLE}>
        {pending ? "Limitlər hələ qoşulmayıb" : "Limitlər oxunmadı"}
      </p>
      <p className={`mt-2 ${HINT}`}>
        {pending
          ? "Baza yenilənəndən sonra buradan dəyişmək olacaq."
          : "Səhifəni yeniləyin. Limitlərin özü bazada qüvvədə qalır."}
      </p>
    </div>
  );
}

/** The two caps in shares, against what is taken now. */
function inShares(caps: ShareCaps, othersPct: number, externalPct: number) {
  return {
    floor: capRoom(caps.totalUnits, 100 - othersPct, 0).limit,
    others: capRoom(caps.totalUnits, othersPct, caps.othersUnits),
    external: capRoom(caps.totalUnits, externalPct, caps.externalUnits),
  };
}

function CapsForm({ caps }: { caps: ShareCaps }) {
  const router = useRouter();
  const [others, setOthers] = useState(() => typed(caps.othersPct));
  const [external, setExternal] = useState(() => typed(caps.externalPct));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const parsed = parseShareCaps(others, external);
  const next =
    "othersPct" in parsed &&
    (parsed.othersPct !== caps.othersPct || parsed.externalPct !== caps.externalPct)
      ? parsed
      : null;
  // Say what is wrong as it is typed, but not about a field being emptied
  // to type a new number.
  const typingError =
    others.trim() !== "" && external.trim() !== "" && "error" in parsed
      ? parsed.error
      : null;
  const shownError = error ?? typingError;

  const edit = (set: (v: string) => void) => (v: string) => {
    set(v);
    setMsg(null);
    setError(null);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!next || busy) return;
    // Any limit is allowed; one that gives away the majority is worth a
    // second look, in case 100 was typed for 10.
    if (
      next.othersPct > 50 &&
      next.othersPct > caps.othersPct &&
      !window.confirm(
        `Bu limitlə payların yarısından çoxu başqalarına keçə bilər: sizdə ən az ${pct(100 - next.othersPct)} qalacaq. Yadda saxlanılsın?`,
      )
    ) {
      return;
    }

    setBusy(true);
    setMsg(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/share-caps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error ?? "Yadda saxlanılmadı.");
        return;
      }
      setOthers(typed(next.othersPct));
      setExternal(typed(next.externalPct));
      setMsg("Yadda saxlanıldı — növbəti sifarişdən qüvvədədir.");
      router.refresh();
    } catch {
      setError("Yadda saxlanılmadı.");
    } finally {
      setBusy(false);
    }
  };

  const now = inShares(caps, caps.othersPct, caps.externalPct);
  const then = next ? inShares(caps, next.othersPct, next.externalPct) : null;
  const shown = next ?? caps;

  const rows: { label: string; note?: string; now: number; then?: number }[] = [
    {
      label: "Sizdə ən az",
      note: `indi ${formatUnits(caps.totalUnits - caps.othersUnits)}`,
      now: now.floor,
      then: then?.floor,
    },
    {
      label: "Başqalarında ən çox",
      note: `tutulub ${formatUnits(caps.othersUnits)}`,
      now: now.others.limit,
      then: then?.others.limit,
    },
    {
      label: "Kənar üzvlərdə ən çox",
      note: `tutulub ${formatUnits(caps.externalUnits)}`,
      now: now.external.limit,
      then: then?.external.limit,
    },
    { label: "Hələ satıla bilər", now: now.others.free, then: then?.others.free },
  ];

  // More is held than the limit allows: worth saying what that means.
  // (Members can still trade among themselves; that moves nothing of his.)
  const { others: o, external: x } = then ?? now;
  const over =
    o.over > 0
      ? `Başqalarında olan paylar bu limitdən ${formatUnits(o.over)} pay çoxdur. Heç kim payını itirmir; yer açılana qədər sadəcə sizdən yeni pay satılmır.`
      : x.over > 0
        ? `Kənar üzvlərin payları və açıq alış sifarişləri bu limitdən ${formatUnits(x.over)} pay çoxdur. Heç kim payını itirmir, verilmiş sifariş də qalır; yer açılana qədər onlar yeni alış sifarişi verə bilmir.`
        : null;

  return (
    <form onSubmit={save} className={CARD}>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="min-w-0">
          <p className={EYEBROW}>Pay limitləri</p>
          <p className={CARD_TITLE}>Sizdə ən az {pct(100 - caps.othersPct)} qalır</p>

          <div className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
            <PctField
              label="Sizdən başqa hamı"
              value={others}
              onChange={edit(setOthers)}
              invalid={typingError != null}
            />
            <PctField
              label="O cümlədən kənar üzvlər"
              value={external}
              onChange={edit(setExternal)}
              invalid={typingError != null}
            />
          </div>

          {next && next.othersPct !== caps.othersPct ? (
            <p className="mt-2 text-xs text-black/60 dark:text-white/65">
              Sizdə ən az {pct(100 - next.othersPct)} qalacaq.
            </p>
          ) : null}
          {over ? (
            <p className="mt-2 text-xs leading-5 text-black/60 dark:text-white/65">
              {over}
            </p>
          ) : null}
          {msg ? <p className={`${OK_TEXT} mt-2`}>{msg}</p> : null}
          {shownError ? (
            <p className={`${ERROR_TEXT} mt-2`}>{shownError}</p>
          ) : null}

          <button
            type="submit"
            disabled={busy || !next}
            className={`${BTN_GREEN} mt-4`}
          >
            {busy ? "Saxlanılır..." : "Yadda saxla"}
          </button>
        </div>

        <div className={`${INSET} min-w-0 self-start overflow-x-auto px-4 py-3.5`}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[10px] uppercase tracking-[0.14em] text-black/45 dark:text-white/50">
                <th className="pb-2 text-left font-semibold">
                  {formatUnits(caps.totalUnits)} pay
                </th>
                <th className="pb-2 text-right font-semibold">Hazırda</th>
                {then ? (
                  <th className="pb-2 text-right font-semibold text-brand-green dark:text-emerald-400">
                    Yeni
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.label}
                  className="border-t border-black/5 dark:border-white/10"
                >
                  <td className="py-2 pr-2">
                    <span className="text-ink dark:text-white/90">{r.label}</span>
                    {r.note ? (
                      <span className="num block whitespace-nowrap text-[11px] text-black/45 dark:text-white/50 sm:ml-1.5 sm:inline">
                        {r.note}
                      </span>
                    ) : null}
                  </td>
                  <td className="num py-2 text-right text-black/70 dark:text-white/75">
                    {formatUnits(r.now)}
                  </td>
                  {r.then != null ? (
                    <td className="num py-2 pl-3 text-right font-semibold text-ink dark:text-white/90">
                      {formatUnits(r.then)}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ul className={`${HINT} mt-4 space-y-1`}>
        <li>
          · Kənar üzvlərin limiti ümumi limitin içindədir: onu tam doldursalar,
          ailəyə {pct(shown.othersPct - shown.externalPct)} qalır.
        </li>
        <li>
          · Limitlər bazardakı yeni sifarişlərə aiddir, öz satış sifarişiniz də
          daxil. Cədvəldə əl ilə edilən dəyişikliyi yoxlamır.
        </li>
      </ul>
    </form>
  );
}

function PctField({
  label,
  value,
  onChange,
  invalid,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  invalid: boolean;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[10px] uppercase tracking-[0.18em] text-black/45 dark:text-white/50">
        {label}
      </span>
      <span className="flex items-center gap-2">
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={`${label}, faizlə`}
          aria-invalid={invalid}
          className={`${INPUT} w-24 focus:border-brand-green`}
        />
        <span className="text-sm text-black/55 dark:text-white/60">%</span>
      </span>
    </label>
  );
}
