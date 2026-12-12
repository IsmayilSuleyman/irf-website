"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatAzn, formatUnits } from "@/lib/portfolio";
import {
  foldHolderName,
  type BondPaymentDue,
  type RecentPayment,
  type RecordableSeries,
} from "@/lib/bondPaymentsDue";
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

// Tənzimləmələr → İstiqraz ödənişləri. What used to be a bare "pick a
// series, a kind and a date" form on /bonds is now a list that already
// knows what is owed: every coupon / nominal payment due within a week (or
// overdue), who gets how much, and one button to record it once the money
// has actually been paid. The same list drives the admin's reminder in the
// bell (sync_bond_payment_reminders). The old form is still here, folded,
// for recording some other date — an early coupon, say.

/** Is the bell/push reminder installed in the database? */
export type ReminderStatus = "active" | "pending" | "unknown";

type Kind = "coupon" | "principal";

const KIND_LABEL: Record<Kind, string> = {
  coupon: "Kupon",
  principal: "Nominal dəyər",
};

/** 2026-12-14 → 14.12.2026 */
const fmtDate = (iso: string) => iso.split("-").reverse().join(".");

function duePill(days: number): { text: string; cls: string } {
  if (days < 0) {
    return {
      text: `${-days} gün gecikib`,
      cls: "bg-status-late-soft dark:bg-status-late/20 text-status-late dark:text-rose-400",
    };
  }
  if (days === 0) {
    return {
      text: "Bu gün",
      cls: "bg-amber-500/15 text-status-warn dark:text-amber-400",
    };
  }
  return {
    text: `${days} gün qalıb`,
    cls: "bg-bank-blue-soft dark:bg-bank-blue/20 text-bank-blue dark:text-blue-400",
  };
}

const LABEL =
  "text-[10px] font-semibold uppercase tracking-[0.18em] text-black/45 dark:text-white/50";

/** One payment date in the two small lists: a single line from sm up, two
 *  short lines on phones (what · how much, over when · to how many). */
function PaymentLine({
  title,
  date,
  note,
  holders,
  totalAzn,
}: {
  title: string;
  /** YYYY-MM-DD */
  date: string;
  note?: string;
  holders: number;
  totalAzn: number;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2 text-xs">
      <span className="flex min-w-0 flex-col gap-x-1.5 sm:flex-row">
        <span className="text-black/70 dark:text-white/75">{title}</span>
        <span className="text-black/45 dark:text-white/50">
          <span className="hidden sm:inline">· </span>
          <span className="num">{fmtDate(date)}</span>
          {note ? ` · ${note}` : null}
        </span>
      </span>
      <span className="flex shrink-0 flex-col-reverse items-end gap-x-1.5 sm:flex-row sm:items-baseline">
        <span className="whitespace-nowrap text-black/45 dark:text-white/50">
          {holders} sahib
          <span className="hidden sm:inline"> ·</span>
        </span>
        <span className="num whitespace-nowrap text-black/70 dark:text-white/75">
          {formatAzn(totalAzn)}
        </span>
      </span>
    </div>
  );
}

export function BondPaymentsCard({
  due,
  upcoming,
  series,
  recent,
  selfNames,
  reminder,
  loadFailed,
}: {
  /** Overdue, due today, or due within the reminder window — oldest first. */
  due: BondPaymentDue[];
  /** The next payment of each series beyond the window. */
  upcoming: BondPaymentDue[];
  /** Series a payment can be recorded for (not cancelled). */
  series: RecordableSeries[];
  recent: RecentPayment[];
  /** Folded names that are the viewer himself — his rows get an "özün" tag. */
  selfNames: string[];
  reminder: ReminderStatus;
  /** A table read failed: say so instead of showing "nothing due". */
  loadFailed: boolean;
}) {
  const router = useRouter();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The folded form for another date.
  const [seriesId, setSeriesId] = useState(series[0]?.id ?? "");
  const [kind, setKind] = useState<Kind>("coupon");
  const [dueDate, setDueDate] = useState("");

  const record = async (
    key: string,
    target: { seriesId: string; seriesName: string; kind: Kind; dueDate: string },
    detail: string,
  ) => {
    const what =
      target.kind === "principal" ? "nominal dəyər ödənişini" : "kupon ödənişini";
    const closing =
      target.kind === "principal"
        ? "\n\nNominal qeyd edildikdə seriya bağlanır."
        : "";
    if (
      !window.confirm(
        `${target.seriesName} üzrə ${fmtDate(target.dueDate)} tarixli ${what}${detail} qeyd etmək istədiyinizə əminsiniz?${closing}`,
      )
    ) {
      return;
    }

    setBusyKey(key);
    setMsg(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/bonds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "record_payment",
          seriesId: target.seriesId,
          kind: target.kind,
          dueDate: target.dueDate,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error ?? "Qeyd alınmadı.");
        return;
      }
      const r = (json.result ?? {}) as { count?: number; total_azn?: number };
      setMsg(
        Number(r.count) > 0
          ? `${target.seriesName} · ${KIND_LABEL[target.kind]} · ${fmtDate(target.dueDate)} qeyd edildi: ${r.count} sahib, cəmi ${formatAzn(Number(r.total_azn ?? 0))}.`
          : "Yeni qeyd yoxdur (artıq qeyd edilib və ya sahib yoxdur).",
      );
      router.refresh();
    } catch {
      setError("Qeyd alınmadı.");
    } finally {
      setBusyKey(null);
    }
  };

  // router.refresh() keeps client state, so a series issued (or cancelled)
  // since mount can leave seriesId pointing nowhere — fall back to the first.
  const selected = series.find((s) => s.id === seriesId) ?? series[0] ?? null;
  const recordedCoupons = new Set(selected?.recordedCoupons ?? []);
  const schedule = selected?.schedule ?? [];
  const defaultCouponDate =
    schedule.find((d) => !recordedCoupons.has(d)) ??
    schedule[schedule.length - 1] ??
    "";
  const principalDone = selected?.status === "matured";
  const effectiveKind: Kind = kind === "principal" && principalDone ? "coupon" : kind;
  const effectiveDueDate =
    effectiveKind === "principal"
      ? (selected?.maturityDate ?? "")
      : schedule.includes(dueDate)
        ? dueDate
        : defaultCouponDate;

  const lateCount = due.filter((p) => p.stage === "late").length;
  const title = loadFailed
    ? "İstiqraz məlumatları yüklənmədi"
    : due.length === 0
      ? "Yaxın 7 gündə ödəniş yoxdur"
      : lateCount > 0
        ? `${due.length} ödəniş gözləyir — ${lateCount} gecikir`
        : `${due.length} ödəniş gözləyir`;

  const isSelf = (holder: string) => selfNames.includes(foldHolderName(holder));

  return (
    <div className={CARD}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className={EYEBROW}>İstiqraz ödənişləri</p>
          <p className={CARD_TITLE}>{title}</p>
        </div>
        {reminder !== "unknown" ? (
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] ${
              reminder === "active"
                ? "bg-brand-green-mist text-status-paid dark:bg-brand-green/15 dark:text-emerald-400"
                : "bg-amber-500/15 text-status-warn dark:text-amber-400"
            }`}
          >
            <span
              aria-hidden
              className={`h-1.5 w-1.5 rounded-full ${
                reminder === "active" ? "bg-brand-green" : "bg-amber-500"
              }`}
            />
            {reminder === "active" ? "Xatırlatma aktivdir" : "Xatırlatma qoşulmayıb"}
          </span>
        ) : null}
      </div>

      {loadFailed ? (
        // The page passes no lists in this state: a list worked out from
        // part of the book could show a paid date as overdue.
        <p className={`${HINT} mt-2`}>
          Siyahı yarımçıq məlumatdan qurulmur — səhifəni yeniləyin. Qeyd
          olunmuş ödənişlərə heç nə olmayıb.
        </p>
      ) : (
        <p className={`${HINT} mt-2`}>
          Ödənişi bankdan kənarda etdikdən sonra burada qeyd edin — sahiblərə
          bildiriş gedir və ödəniş tarixçəyə düşür.{" "}
          {reminder === "pending"
            ? "Zəng və push xatırlatması baza yenilənəndən sonra işə düşəcək; bu siyahı isə artıq işləyir."
            : "Ödənişə 7 gün qalmış, ödəniş günü və gecikəndə sənə zəngdə və push ilə xatırlatma gəlir."}
        </p>
      )}

      {msg ? <p className={`${OK_TEXT} mt-3`}>{msg}</p> : null}
      {error ? <p className={`${ERROR_TEXT} mt-3`}>{error}</p> : null}

      {due.length > 0 ? (
        <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
          {due.map((p) => {
            const key = `${p.seriesId}|${p.kind}|${p.dueDate}`;
            const pill = duePill(p.daysLeft);
            return (
              <div key={key} className={`${INSET} flex flex-col px-4 py-3.5`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink dark:text-white/90">
                      {p.seriesName} · {KIND_LABEL[p.kind]}
                    </p>
                    <p className="num mt-0.5 text-[12px] text-black/55 dark:text-white/60">
                      {fmtDate(p.dueDate)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] ${pill.cls}`}
                  >
                    {pill.text}
                  </span>
                </div>

                <div className="mt-3 flex flex-col divide-y divide-black/5 border-t border-black/5 dark:divide-white/10 dark:border-white/10">
                  {p.owed.map((o) => (
                    <div
                      key={o.holder}
                      className="flex items-baseline justify-between gap-3 py-2 text-[13px]"
                    >
                      <span className="flex min-w-0 flex-col gap-x-2 sm:flex-row sm:items-baseline">
                        <span className="text-black/70 dark:text-white/75">
                          <span className="break-words">{o.holder}</span>
                          {isSelf(o.holder) ? (
                            <span className="ml-1.5 whitespace-nowrap rounded-full bg-black/5 px-1.5 py-0.5 text-[10px] font-medium text-black/50 dark:bg-white/10 dark:text-white/55">
                              özün
                            </span>
                          ) : null}
                        </span>
                        <span className="num whitespace-nowrap text-[11px] text-black/45 dark:text-white/50">
                          {formatUnits(o.units)} istiqraz
                        </span>
                      </span>
                      <span className="num shrink-0 font-medium text-ink dark:text-white/90">
                        {formatAzn(o.amountAzn)}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Phones: the total as one more row of the list (label left,
                    amount right), then the button across the card — the same
                    shape whatever the amount. From sm up: one line. */}
                <div className="mt-auto flex flex-col gap-2.5 border-t border-black/5 pt-3 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <span className="flex min-w-0 items-baseline justify-between gap-x-1.5 text-[12px] text-black/55 dark:text-white/60 sm:justify-start">
                    <span className="whitespace-nowrap">
                      Cəmi
                      <span className="sm:hidden"> · {p.holders} sahib</span>
                    </span>
                    <span className="num whitespace-nowrap font-semibold text-ink dark:text-white/90">
                      {formatAzn(p.totalAzn)}
                    </span>
                    <span className="hidden whitespace-nowrap sm:inline">
                      · {p.holders} sahib
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={busyKey != null}
                    onClick={() =>
                      record(
                        key,
                        p,
                        ` (${p.holders} sahib, cəmi ${formatAzn(p.totalAzn)})`,
                      )
                    }
                    className={`${BTN_BLUE} w-full shrink-0 sm:w-auto`}
                  >
                    {busyKey === key ? "Qeyd edilir..." : "Ödənişi qeyd et"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {upcoming.length > 0 ? (
        <div className="mt-5">
          <p className={LABEL}>Növbəti ödənişlər</p>
          <div className="mt-1 flex flex-col divide-y divide-black/5 dark:divide-white/10">
            {upcoming.map((p) => (
              <PaymentLine
                key={`${p.seriesId}|${p.kind}|${p.dueDate}`}
                title={`${p.seriesName} · ${KIND_LABEL[p.kind]}`}
                date={p.dueDate}
                note={`${p.daysLeft} gün qalıb`}
                holders={p.holders}
                totalAzn={p.totalAzn}
              />
            ))}
          </div>
        </div>
      ) : null}

      {series.length > 0 && selected ? (
        <details className="group mt-5 border-t border-black/5 pt-3 dark:border-white/10">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-[12px] font-semibold text-bank-blue dark:text-blue-400 [&::-webkit-details-marker]:hidden">
            <span
              aria-hidden
              className="inline-block transition-transform group-open:rotate-90"
            >
              ›
            </span>
            <span className="whitespace-nowrap">Başqa tarix üzrə qeyd et</span>
            <span className="hidden font-normal text-black/45 dark:text-white/50 sm:inline">
              — erkən ödəniş üçün
            </span>
          </summary>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className="col-span-2 flex flex-col gap-1.5 sm:col-span-1">
              <span className={LABEL}>Seriya</span>
              <select
                value={selected.id}
                onChange={(e) => setSeriesId(e.target.value)}
                className={`${INPUT} w-full focus:border-bank-blue`}
              >
                {series.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL}>Növ</span>
              <select
                value={effectiveKind}
                onChange={(e) => setKind(e.target.value as Kind)}
                className={`${INPUT} w-full focus:border-bank-blue`}
              >
                <option value="coupon">Kupon</option>
                <option value="principal" disabled={principalDone}>
                  Nominal{principalDone ? " — qeyd edilib" : ""}
                </option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL}>Tarix</span>
              {effectiveKind === "principal" ? (
                <span
                  className={`${INPUT} flex w-full items-center bg-black/[0.02] dark:bg-white/5`}
                >
                  {fmtDate(selected.maturityDate)}
                </span>
              ) : (
                // The database only accepts dates that sit exactly on the
                // coupon schedule, so this is a pick-list, not free text.
                <select
                  value={effectiveDueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className={`${INPUT} w-full focus:border-bank-blue`}
                >
                  {schedule.map((d) => (
                    <option key={d} value={d}>
                      {fmtDate(d)}
                      {recordedCoupons.has(d) ? " — qeyd edilib" : ""}
                    </option>
                  ))}
                </select>
              )}
            </label>
          </div>

          <button
            type="button"
            disabled={busyKey != null || !effectiveDueDate}
            onClick={() =>
              record(
                "manual",
                {
                  seriesId: selected.id,
                  seriesName: selected.name,
                  kind: effectiveKind,
                  dueDate: effectiveDueDate,
                },
                "",
              )
            }
            className={`${BTN_BLUE} mt-4`}
          >
            {busyKey === "manual" ? "Qeyd edilir..." : "Ödənişi qeyd et"}
          </button>
        </details>
      ) : null}

      {recent.length > 0 ? (
        <div className="mt-5 border-t border-black/5 pt-3 dark:border-white/10">
          <p className={LABEL}>Son qeydlər</p>
          <div className="mt-1 flex flex-col divide-y divide-black/5 dark:divide-white/10">
            {recent.map((g) => (
              <PaymentLine
                key={`${g.seriesName}|${g.kind}|${g.dueDate}`}
                title={`${g.seriesName} · ${KIND_LABEL[g.kind]}`}
                date={g.dueDate}
                holders={g.holders}
                totalAzn={g.totalAzn}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
