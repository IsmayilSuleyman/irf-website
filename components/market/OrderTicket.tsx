"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { m } from "framer-motion";
import { PillSwitch } from "@/components/PillSwitch";
import { formatAzn, formatGroupedTrim, formatUnits } from "@/lib/portfolio";
import type { MarketStatus } from "@/lib/market";

export type Side = "buy" | "sell";

export function OrderTicket({
  status,
  availableToSell,
  side,
  onSide,
  price,
  onPrice: setPrice,
}: {
  status: MarketStatus;
  availableToSell: number;
  /** Side and price live in TradeDesk: the order book writes them too. */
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
  const validU = Number.isFinite(u) && u > 0;
  const validP = Number.isFinite(p) && p > 0;
  const total = validU && validP ? u * p : 0;
  const fundSellActive = status.fund_sell_capacity > 0;
  // External members: what ALL externals hold together (held + pending +
  // open buys) is capped at external_cap_pct of the fund — a shared slice.
  // place_order enforces it; the ticket mirrors it so the limit is explained
  // before the order is refused.
  const externalCap = status.is_external ? status.external_buy_capacity : null;
  const externalCapLabel = `${String(Math.round(status.external_cap_pct * 10000) / 100).replace(".", ",")}%`;
  const overExternalCap =
    side === "buy" && externalCap != null && validU && u > externalCap;
  const overAvailable = side === "sell" && validU && u > availableToSell;

  // Neither side makes sense below the Fund buyback (Satış): the Fund itself
  // bids that price, so a lower order could never fill. Sell offers are also
  // capped at 1.5x the Fund offer (Fonddan alış) as an upper sanity bound.
  const maxSell = Number((status.alis * 1.5).toFixed(2));
  const belowFloor = validP && p < status.satis;
  const aboveCap = side === "sell" && validP && p > maxSell;
  let hint: string | null = null;
  if (belowFloor) {
    hint =
      side === "sell"
        ? `Satış qiyməti ən az ${formatAzn(status.satis)} olmalıdır.`
        : `Alış qiyməti ən az ${formatAzn(status.satis)} olmalıdır — Fond payları bu qiymətə geri alır.`;
  } else if (aboveCap) {
    hint = `Satış qiyməti ən çox ${formatAzn(maxSell)} ola bilər (Fonddan alış qiymətinin 1,5 misli).`;
  } else if (overAvailable) {
    hint = `Sata biləcəyiniz maksimum: ${formatUnits(availableToSell)} pay.`;
  } else if (overExternalCap) {
    hint = `Kənar üzvlərin ümumi limiti: hazırda ala biləcəyiniz maksimum ${formatUnits(externalCap)} pay (bütün kənar üzvlər birlikdə payların ${externalCapLabel}-i).`;
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!validU || !validP) {
      setError("Pay sayı və qiymət düzgün daxil edilməlidir.");
      return;
    }
    if (belowFloor) {
      setError(`Qiymət ən az ${formatAzn(status.satis)} olmalıdır.`);
      return;
    }
    if (aboveCap) {
      setError(`Satış qiyməti ən çox ${formatAzn(maxSell)} ola bilər.`);
      return;
    }
    setLoading(true);
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ side, units: u, price: p }),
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
        ? `${formatUnits(filled)} pay uyğunlaşdırıldı (İsmayılın təsdiqi gözlənilir). Kitabda qalan: ${formatUnits(remaining)} pay.`
        : `Sifariş kitaba əlavə edildi: ${formatUnits(remaining)} pay gözləyir.`,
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
          onChange={onSide}
          options={[
            { key: "buy", label: "Al" },
            { key: "sell", label: "Sat", tone: "sell" },
          ]}
        />
      </div>

      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <Field
          label="Pay sayı"
          value={units}
          onChange={setUnits}
          placeholder="0"
          suffix={
            side === "sell" ? `mövcud: ${formatUnits(availableToSell)}` : undefined
          }
        />
        <Field
          label="Qiymət (1 pay)"
          value={price}
          onChange={setPrice}
          placeholder="0"
          suffix="₼"
        />

        <div className="flex flex-wrap gap-2">
          {side === "sell" ? (
            <Shortcut label={`Fonda sat — ${formatAzn(status.satis)}`} onClick={() => setPrice(String(status.satis))} />
          ) : (
            <Shortcut
              label={
                fundSellActive
                  ? `Fonddan al — ${formatAzn(status.alis)}`
                  : "Fond hazırda satmır"
              }
              onClick={() => fundSellActive && setPrice(String(status.alis))}
              disabled={!fundSellActive}
            />
          )}
        </div>

        {externalCap != null && side === "buy" ? (
          <p className="text-[12px] leading-relaxed text-black/55 dark:text-white/60">
            Kənar üzvlər birlikdə payların {externalCapLabel}-i qədər ala bilər ·
            hazırda qalan: <span className="num">{formatUnits(externalCap)}</span> pay
          </p>
        ) : null}
        {status.own_floor_pct != null && side === "sell" ? (
          <p className="text-[12px] leading-relaxed text-black/55 dark:text-white/60">
            Payların ən azı{" "}
            <span className="num">{formatGroupedTrim(status.own_floor_pct * 100, 2)}</span>%-i
            sizdə qalır · limit{" "}
            <Link
              href="/settings"
              className="font-semibold text-brand-green-deep hover:underline dark:text-emerald-400"
            >
              Tənzimləmələrdə
            </Link>{" "}
            dəyişir
          </p>
        ) : null}

        <div className="flex items-baseline justify-between border-t border-[color:var(--glass-border)] pt-3.5 text-sm">
          <span className="text-black/60 dark:text-white/65">Cəmi (təxmini)</span>
          <span className="num text-xl font-bold text-black/85 dark:text-white/90">{formatAzn(total)}</span>
        </div>

        {hint && <div className="text-[13px] leading-relaxed text-brand-red dark:text-red-400">{hint}</div>}
        {error && <div className="text-[13px] leading-relaxed text-brand-red dark:text-red-400">{error}</div>}
        {success && <div className="text-[13px] leading-relaxed text-brand-green-deep dark:text-emerald-400">{success}</div>}

        <m.button
          type="submit"
          disabled={loading || belowFloor || aboveCap || overExternalCap || overAvailable}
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
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  suffix?: string;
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
        inputMode="decimal"
        min="0"
        step="any"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="num h-11 border-b border-black/15 bg-transparent px-0 text-[19px] font-medium text-black/85 outline-none transition placeholder:text-black/30 focus:border-brand-green dark:border-white/20 dark:text-white/90 dark:placeholder:text-white/30"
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
      className="min-h-[36px] rounded-full border border-black/10 px-3.5 text-[12px] font-medium text-black/70 transition hover:border-brand-green hover:text-brand-green-deep disabled:pointer-events-none disabled:opacity-50 dark:border-white/15 dark:text-white/75 dark:hover:text-emerald-400"
    >
      {label}
    </button>
  );
}
