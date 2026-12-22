"use client";

import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { m } from "framer-motion";
import { PillSwitch } from "@/components/PillSwitch";
import { formatAzn, formatUnits } from "@/lib/portfolio";
import type { BondSeries } from "@/lib/bonds";

export type Side = "buy" | "sell";

export function BondTicket({
  series,
  side,
  onSide: setSide,
  price,
  onPrice: setPrice,
}: {
  series: BondSeries;
  /** Side and price live in BondDesk, so the book can write them. */
  side: Side;
  onSide: (side: Side) => void;
  price: string;
  onPrice: (price: string) => void;
}) {
  const router = useRouter();
  const [units, setUnits] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const u = Number(units);
  const p = Number(price);
  const validU = Number.isInteger(u) && u > 0;
  const validP = Number.isFinite(p) && p > 0;
  const total = validU && validP ? u * p : 0;

  // Mirrors the DB price bounds: 10%–200% of face value.
  const minPrice = Math.round(series.face_value_azn * 0.1 * 100) / 100;
  const maxPrice = Math.round(series.face_value_azn * 2 * 100) / 100;
  const outOfBounds = validP && (p < minPrice || p > maxPrice);
  const primaryActive = series.primary_available > 0;

  let hint: string | null = null;
  if (outOfBounds) {
    hint = `Qiymət ${formatAzn(minPrice)} ilə ${formatAzn(maxPrice)} arasında olmalıdır.`;
  } else if (side === "sell" && validU && u > series.my_available) {
    hint = `Sata biləcəyiniz maksimum: ${formatUnits(series.my_available)} istiqraz.`;
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!validU) {
      setError("İstiqraz sayı müsbət tam ədəd olmalıdır.");
      return;
    }
    if (!validP) {
      setError("Qiymət düzgün daxil edilməlidir.");
      return;
    }
    if (outOfBounds) {
      setError(`Qiymət ${formatAzn(minPrice)} ilə ${formatAzn(maxPrice)} arasında olmalıdır.`);
      return;
    }
    setLoading(true);
    const res = await fetch("/api/bonds/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ seriesId: series.id, side, units: u, price: p }),
    });
    const json = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(json.error ?? "Sifariş yerləşdirilmədi.");
      return;
    }
    const fills: Array<{ units: number }> = json.result?.fills ?? [];
    const remaining = Number(json.result?.remaining ?? 0);
    const filled = fills.reduce((s, f) => s + Number(f.units), 0);
    setSuccess(
      filled > 0
        ? `${formatUnits(filled)} istiqraz uyğunlaşdırıldı (İsmayılın təsdiqi gözlənilir). Kitabda qalan: ${formatUnits(remaining)} istiqraz.`
        : `Sifariş kitaba əlavə edildi: ${formatUnits(remaining)} istiqraz gözləyir.`,
    );
    setUnits("");
    setPrice("");
    router.refresh();
  };

  return (
    <section className="glass flex flex-col gap-5 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="card-label">Sifariş ver</h2>
        <PillSwitch
          label="Sifarişin növü"
          value={side}
          onChange={setSide}
          options={[
            { key: "buy", label: "Al" },
            { key: "sell", label: "Sat", tone: "sell" },
          ]}
        />
      </div>

      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <Field
          label="İstiqraz sayı"
          value={units}
          onChange={setUnits}
          placeholder="0"
          integer
          suffix={
            side === "sell" ? `mövcud: ${formatUnits(series.my_available)}` : undefined
          }
        />
        <Field
          label="Qiymət (1 istiqraz)"
          value={price}
          onChange={setPrice}
          placeholder="0"
          suffix="₼"
        />

        <div className="flex flex-wrap gap-2">
          {side === "sell" ? (
            <Shortcut
              label={`Nominal dəyər — ${formatAzn(series.face_value_azn)}`}
              onClick={() => setPrice(String(series.face_value_azn))}
            />
          ) : (
            <Shortcut
              label={
                primaryActive
                  ? `Bankdan al — ${formatAzn(series.issue_price_azn)}`
                  : "Bank inventarı bitib"
              }
              onClick={() => primaryActive && setPrice(String(series.issue_price_azn))}
              disabled={!primaryActive}
            />
          )}
        </div>

        <div className="flex items-baseline justify-between border-t border-[color:var(--glass-border)] pt-3.5 text-sm">
          <span className="text-black/60 dark:text-white/65">Cəmi (təxmini)</span>
          <span className="num text-xl font-bold text-black/85 dark:text-white/90">{formatAzn(total)}</span>
        </div>

        {hint && <div className="text-[13px] leading-relaxed text-brand-red dark:text-red-400">{hint}</div>}
        {error && <div className="text-[13px] leading-relaxed text-brand-red dark:text-red-400">{error}</div>}
        {success && <div className="text-[13px] leading-relaxed text-brand-green-deep dark:text-emerald-400">{success}</div>}

        <m.button
          type="submit"
          disabled={loading || outOfBounds}
          whileTap={{ scale: 0.98 }}
          className={`min-h-[48px] rounded-xl px-4 text-[15px] font-semibold text-white transition hover:brightness-110 disabled:opacity-60 ${
            side === "sell" ? "bg-red-700" : "bg-brand-green-deep"
          }`}
        >
          {loading ? "Göndərilir..." : side === "sell" ? "Satış sifarişi ver" : "Alış sifarişi ver"}
        </m.button>
      </form>
    </section>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  suffix,
  integer,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  suffix?: string;
  integer?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3 text-[13px] text-black/60 dark:text-white/65">
        <label htmlFor={id}>{label}</label>
        {suffix && <span className="num text-[12px]">{suffix}</span>}
      </div>
      <input
        id={id}
        type="number"
        inputMode={integer ? "numeric" : "decimal"}
        min="0"
        step={integer ? "1" : "any"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="num h-11 border-b border-black/15 bg-transparent px-0 text-[19px] font-medium text-black/85 outline-none transition placeholder:text-black/30 focus:border-bank-blue dark:border-white/20 dark:text-white/90 dark:placeholder:text-white/30"
      />
    </div>
  );
}

function Shortcut({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="min-h-[36px] rounded-full border border-black/10 px-3.5 text-[12px] font-medium text-black/70 transition hover:border-bank-blue hover:text-bank-blue disabled:pointer-events-none disabled:opacity-50 dark:border-white/15 dark:text-white/75 dark:hover:text-blue-400"
    >
      {label}
    </button>
  );
}
