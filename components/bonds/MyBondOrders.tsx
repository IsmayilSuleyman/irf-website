"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatAzn, formatUnits } from "@/lib/portfolio";
import type { BondOrderRow } from "@/lib/bonds";

const STATUS_LABEL: Record<BondOrderRow["status"], string> = {
  open: "Açıq",
  partial: "Qismən",
  filled: "Tamamlandı",
  cancelled: "Ləğv edildi",
};

export function MyBondOrders({
  orders,
  seriesNames,
}: {
  orders: BondOrderRow[];
  seriesNames: Record<string, string>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cancel = async (id: string) => {
    setBusy(id);
    setError(null);
    const res = await fetch("/api/bonds/orders", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: id }),
    });
    const json = await res.json();
    setBusy(null);
    if (!res.ok) {
      setError(json.error ?? "Ləğv edilmədi.");
      return;
    }
    router.refresh();
  };

  const remove = async (id: string) => {
    setBusy(id);
    setError(null);
    const res = await fetch("/api/bonds/orders", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: id, mode: "delete" }),
    });
    const json = await res.json();
    setBusy(null);
    if (!res.ok) {
      setError(json.error ?? "Silinmədi.");
      return;
    }
    router.refresh();
  };

  return (
    <div className="flex flex-col">
      {error && <div className="py-1 text-[13px] text-brand-red dark:text-red-400">{error}</div>}
      {orders.length === 0 ? (
        <div className="py-5 text-center text-[13px] text-black/55 dark:text-white/60">
          Hələ sifariş yoxdur.
        </div>
      ) : (
        <div className="flex flex-col divide-y divide-[color:var(--glass-border)]">
          {orders.map((o) => {
            const active = o.status === "open" || o.status === "partial";
            return (
              <div key={o.id} className="flex items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[12px] min-w-[40px] text-center font-semibold ${
                      o.side === "sell"
                        ? "bg-brand-red/10 text-brand-red dark:text-red-400"
                        : "bg-brand-green/10 text-brand-green-deep dark:text-emerald-400"
                    }`}
                  >
                    {o.side === "sell" ? "Sat" : "Al"}
                  </span>
                  <div className="flex min-w-0 flex-col">
                    <span className="num text-sm font-medium text-black dark:text-white/90">
                      {formatUnits(o.remaining_units)} / {formatUnits(o.units)} istiqraz
                    </span>
                    <span className="num text-[12px] text-black/55 dark:text-white/60">
                      {seriesNames[o.series_id] ?? "—"} · {formatAzn(o.price)} ·{" "}
                      {STATUS_LABEL[o.status]}
                    </span>
                  </div>
                </div>
                {active ? (
                  <button
                    onClick={() => cancel(o.id)}
                    disabled={busy === o.id}
                    className="min-h-[36px] shrink-0 rounded-full border border-black/10 px-3.5 text-[12px] font-medium text-black/60 dark:border-white/15 dark:text-white/65 transition hover:border-brand-red hover:text-brand-red dark:hover:text-red-400 disabled:opacity-50"
                  >
                    {busy === o.id ? "..." : "Ləğv et"}
                  </button>
                ) : (
                  <button
                    onClick={() => remove(o.id)}
                    disabled={busy === o.id}
                    aria-label="Sifarişi sil"
                    className="min-h-[36px] shrink-0 rounded-full border border-black/10 px-3.5 text-[12px] font-medium text-black/60 dark:border-white/15 dark:text-white/65 transition hover:border-brand-red hover:text-brand-red dark:hover:text-red-400 disabled:opacity-50"
                  >
                    {busy === o.id ? "..." : "Sil"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
