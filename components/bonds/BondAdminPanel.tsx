"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FoldCard } from "@/components/FoldCard";
import { formatGrouped, formatUnits } from "@/lib/portfolio";
import type { BondSeries, BondTradeRow } from "@/lib/bonds";

const price2 = (n: number) => `${formatGrouped(n, 2)} ₼`;

const KIND_LABEL: Record<BondTradeRow["counterparty_kind"], string> = {
  p2p: "İştirakçılar arası",
  primary: "İlkin buraxılış",
};

const card =
  "rounded-[14px] border border-black/10 bg-white/50 p-4 dark:border-white/10 dark:bg-white/[0.04]";
const eyebrow =
  "text-[13px] font-semibold text-black/85 dark:text-white/90";
const inputCls =
  "num rounded-lg border border-black/10 dark:border-white/15 bg-white/80 dark:bg-white/10 px-2.5 py-1.5 text-sm text-ink dark:text-white/90 outline-none focus:border-bank-blue";
const primaryBtn =
  "rounded-full bg-bank-blue min-h-[36px] px-4 text-[13px] font-semibold text-white transition hover:-translate-y-0.5 disabled:opacity-50 disabled:hover:translate-y-0";
const ghostBtn =
  "rounded-full border border-black/10 dark:border-white/15 min-h-[36px] px-3.5 text-[12px] font-medium text-black/60 dark:text-white/60 transition hover:border-brand-red hover:text-brand-red dark:hover:text-red-400 disabled:opacity-50";

/**
 * İsmayıl's bond administration on /bonds: settle trades, issue series.
 * Recording coupon and nominal payments moved to Tənzimləmələr
 * (components/settings/BondPaymentsCard), where the list of what is due
 * and the admin's reminder live; the line under the cards leads there.
 */
export function BondAdminPanel({
  series,
  pending,
  defaultOpen = false,
}: {
  series: BondSeries[];
  pending: BondTradeRow[];
  defaultOpen?: boolean;
}) {
  const seriesNames = useMemo(
    () => Object.fromEntries(series.map((s) => [s.id, s.name])),
    [series],
  );

  return (
    <FoldCard
      title="İdarəetmə"
      aside={
        pending.length > 0
          ? `${pending.length} təsdiq gözləyir`
          : "yalnız admin"
      }
      defaultOpen={defaultOpen}
    >
      <div className="flex flex-col gap-4">
      <Settlements pending={pending} seriesNames={seriesNames} />
      <IssueForm series={series} />
      <p className="px-1 text-[12px] text-black/55 dark:text-white/60">
        Kupon və nominal ödənişlərinin qeydi:{" "}
        <Link
          href="/settings#istiqraz"
          className="font-semibold text-bank-blue transition hover:underline dark:text-blue-400"
        >
          Tənzimləmələr <span aria-hidden>→</span>
        </Link>
      </p>
      </div>
    </FoldCard>
  );
}

function Settlements({
  pending,
  seriesNames,
}: {
  pending: BondTradeRow[];
  seriesNames: Record<string, string>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const act = async (tradeId: string, action: "confirm" | "reject") => {
    setBusy(tradeId + action);
    setError(null);
    const res = await fetch("/api/admin/bonds", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, tradeId }),
    });
    const json = await res.json();
    setBusy(null);
    if (!res.ok) {
      setError(json.error ?? "Əməliyyat alınmadı.");
      return;
    }
    router.refresh();
  };

  return (
    <div className={card}>
      <div className={eyebrow}>İstiqraz hesablaşmaları</div>
      {error && <div className="mt-2 text-xs text-brand-red dark:text-red-400">{error}</div>}
      {pending.length === 0 ? (
        <div className="py-3 text-center text-xs text-black/55 dark:text-white/60">
          Təsdiq gözləyən uyğunlaşma yoxdur.
        </div>
      ) : (
        <div className="mt-2 flex flex-col divide-y divide-black/5 dark:divide-white/10">
          {pending.map((t) => (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm text-ink dark:text-white/90">
                  <span className="font-medium">{t.seller_name}</span>
                  {" → "}
                  <span className="font-medium">{t.buyer_name}</span>
                </span>
                <span className="text-[12px] text-black/55 dark:text-white/60">
                  {seriesNames[t.series_id] ?? "—"} ·{" "}
                  <span className="num">{formatUnits(t.units)}</span> istiqraz ·{" "}
                  <span className="num">{price2(t.price)}</span> · {KIND_LABEL[t.counterparty_kind]}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => act(t.id, "confirm")}
                  disabled={busy === t.id + "confirm"}
                  className={primaryBtn}
                >
                  {busy === t.id + "confirm" ? "..." : "Təsdiqlə"}
                </button>
                <button
                  onClick={() => act(t.id, "reject")}
                  disabled={busy === t.id + "reject"}
                  className={ghostBtn}
                >
                  {busy === t.id + "reject" ? "..." : "Rədd et"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function IssueForm({ series }: { series: BondSeries[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [faceValue, setFaceValue] = useState("100");
  const [couponRate, setCouponRate] = useState("12");
  const [couponPeriod, setCouponPeriod] = useState("3");
  const [termMonths, setTermMonths] = useState("12");
  const [issuePrice, setIssuePrice] = useState("100");
  const [totalUnits, setTotalUnits] = useState("50");
  const [announce, setAnnounce] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const activeSeries = series.filter((s) => s.status === "active");

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMsg(null);

    const term = Number(termMonths);
    const period = Number(couponPeriod);
    if (!name.trim()) {
      setError("Seriya adı tələb olunur.");
      return;
    }
    if (!Number.isInteger(term) || term <= 0 || !Number.isInteger(period) || period <= 0 || term % period !== 0) {
      setError("Müddət kupon dövrünə tam bölünməlidir (məs. 12 ay / 3 ay).");
      return;
    }

    setBusy("issue");
    const res = await fetch("/api/admin/bonds", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "issue",
        name: name.trim(),
        faceValue: Number(faceValue),
        couponRatePct: Number(couponRate),
        couponPeriodMonths: period,
        termMonths: term,
        issuePrice: Number(issuePrice),
        totalUnits: Number(totalUnits),
        announce,
      }),
    });
    const json = await res.json();
    setBusy(null);
    if (!res.ok) {
      setError(json.error ?? "Buraxılış alınmadı.");
      return;
    }
    setMsg(
      announce
        ? `Seriya buraxıldı və ${json.announced ?? 0} istifadəçiyə elan göndərildi.`
        : "Seriya buraxıldı.",
    );
    setName("");
    router.refresh();
  };

  const cancelSeries = async (s: BondSeries) => {
    if (!window.confirm(`${s.name} seriyasını ləğv etmək istədiyinizə əminsiniz? Açıq sifarişlər də ləğv olunacaq.`)) {
      return;
    }
    setBusy("cancel" + s.id);
    setError(null);
    setMsg(null);
    const res = await fetch("/api/admin/bonds", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cancel_series", seriesId: s.id }),
    });
    const json = await res.json();
    setBusy(null);
    if (!res.ok) {
      setError(json.error ?? "Ləğv alınmadı.");
      return;
    }
    setMsg(`${s.name} ləğv edildi.`);
    router.refresh();
  };

  return (
    <form onSubmit={onSubmit} className={card}>
      <div className={eyebrow}>Yeni istiqraz buraxılışı</div>
      {/* Full width since the payments card moved out: the form on the
          left, the active series (and their cancel buttons) on the right;
          one column on phones, as before. */}
      <div
        className={`mt-3 grid grid-cols-1 gap-x-8 gap-y-4 ${
          activeSeries.length > 0 ? "lg:grid-cols-2" : "lg:max-w-xl"
        }`}
      >
        <div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Seriya adı" full>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="İB-2027A"
                className={`${inputCls} w-full`}
              />
            </Field>
            <Field label="Nominal dəyər (₼)">
              <input type="number" min="1" step="0.01" value={faceValue} onChange={(e) => setFaceValue(e.target.value)} className={`${inputCls} w-full`} />
            </Field>
            <Field label="Buraxılış qiyməti (₼)">
              <input type="number" min="1" step="0.01" value={issuePrice} onChange={(e) => setIssuePrice(e.target.value)} className={`${inputCls} w-full`} />
            </Field>
            <Field label="Kupon (illik %)">
              <input type="number" min="0" max="100" step="0.01" value={couponRate} onChange={(e) => setCouponRate(e.target.value)} className={`${inputCls} w-full`} />
            </Field>
            <Field label="Kupon dövrü (ay)">
              <select value={couponPeriod} onChange={(e) => setCouponPeriod(e.target.value)} className={`${inputCls} w-full`}>
                {[1, 2, 3, 4, 6, 12].map((m) => (
                  <option key={m} value={m}>{m} ay</option>
                ))}
              </select>
            </Field>
            <Field label="Müddət (ay)">
              <input type="number" min="1" max="240" step="1" value={termMonths} onChange={(e) => setTermMonths(e.target.value)} className={`${inputCls} w-full`} />
            </Field>
            <Field label="İstiqraz sayı">
              <input type="number" min="1" step="1" value={totalUnits} onChange={(e) => setTotalUnits(e.target.value)} className={`${inputCls} w-full`} />
            </Field>
          </div>

          <label className="mt-3 flex items-center gap-2 text-xs text-black/55 dark:text-white/60">
            <input
              type="checkbox"
              checked={announce}
              onChange={(e) => setAnnounce(e.target.checked)}
              className="h-3.5 w-3.5 accent-bank-blue"
            />
            Bütün istifadəçilərə elan göndər
          </label>

          {error && <div className="mt-2 text-xs text-brand-red dark:text-red-400">{error}</div>}
          {msg && <div className="mt-2 text-xs text-brand-green-deep dark:text-emerald-400">{msg}</div>}

          <button type="submit" disabled={busy === "issue"} className={`${primaryBtn} mt-4`}>
            {busy === "issue" ? "Buraxılır..." : "Seriyanı burax"}
          </button>
        </div>

        {activeSeries.length > 0 && (
          <div className="border-t border-black/5 pt-3 dark:border-white/10 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <div className="text-[12px] font-medium text-black/60 dark:text-white/65">
              Aktiv seriyalar
            </div>
            <div className="mt-1 flex flex-col divide-y divide-black/5 dark:divide-white/10">
              {activeSeries.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                  <span className="text-black/70 dark:text-white/75">
                    {s.name} · satılıb <span className="num">{formatUnits(s.primary_sold)}</span> /{" "}
                    <span className="num">{formatUnits(s.total_units)}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => cancelSeries(s)}
                    disabled={busy === "cancel" + s.id}
                    className={ghostBtn}
                  >
                    {busy === "cancel" + s.id ? "..." : "Ləğv et"}
                  </button>
                </div>
              ))}
            </div>
            <p className="mt-1 text-[12px] leading-4 text-black/55 dark:text-white/60">
              Yalnız heç bir əqdi olmayan seriya ləğv edilə bilər.
            </p>
          </div>
        )}
      </div>
    </form>
  );
}

function Field({
  label,
  children,
  full,
}: {
  label: string;
  children: React.ReactNode;
  full?: boolean;
}) {
  return (
    <label className={`flex flex-col gap-1.5 ${full ? "col-span-2" : ""}`}>
      <span className="text-[12px] font-medium text-black/60 dark:text-white/65">
        {label}
      </span>
      {children}
    </label>
  );
}
