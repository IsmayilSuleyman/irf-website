"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatAzn, formatUnits } from "@/lib/portfolio";
import type { TradeRow } from "@/lib/market";

const norm = (s: string) => s.trim().toLocaleLowerCase("az-AZ").replace(/\s+/g, " ");

/** `trades` arrives without the cancelled ones (MyActivity counts them too). */
export function MyMatches({
  trades,
  userId,
  holderName,
}: {
  trades: TradeRow[];
  userId: string;
  holderName: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reject = async (id: string) => {
    setBusy(id);
    setError(null);
    const res = await fetch("/api/trades", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reject", tradeId: id }),
    });
    const json = await res.json();
    setBusy(null);
    if (!res.ok) {
      setError(json.error ?? "Ləğv edilmədi.");
      return;
    }
    router.refresh();
  };

  return (
    <div className="flex flex-col">
      {error && <div className="py-1 text-[13px] text-brand-red dark:text-red-400">{error}</div>}
      {trades.length === 0 ? (
        <div className="py-5 text-center text-[13px] text-black/55 dark:text-white/60">
          Hələ uyğunlaşma yoxdur.
        </div>
      ) : (
        <div className="flex flex-col divide-y divide-[color:var(--glass-border)]">
          {trades.map((t) => {
            const isBuyer =
              t.buyer_user_id === userId ||
              (!!holderName && norm(t.buyer_name) === norm(holderName));
            const counterparty = isBuyer ? t.seller_name : t.buyer_name;
            const pending = t.status === "pending";
            return (
              <div key={t.id} className="flex items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm font-medium text-black/85 dark:text-white/90">
                    <span className={isBuyer ? "text-brand-green-deep dark:text-emerald-400" : "text-brand-red dark:text-red-400"}>
                      {isBuyer ? "Aldınız" : "Satdınız"}
                    </span>{" "}
                    <span className="num">{formatUnits(t.units)}</span> pay ·{" "}
                    <span className="num">{formatAzn(t.price)}</span>
                  </span>
                  <span className="text-[12px] text-black/55 dark:text-white/60">
                    {counterparty}
                    {pending ? " · İsmayıl ilə hesablaşma gözlənilir" : " · tamamlandı"}
                  </span>
                </div>
                {pending && (
                  <button
                    onClick={() => reject(t.id)}
                    disabled={busy === t.id}
                    className="min-h-[36px] shrink-0 rounded-full border border-black/10 px-3.5 text-[12px] font-medium text-black/60 transition hover:border-brand-red hover:text-brand-red disabled:opacity-50 dark:border-white/15 dark:text-white/65 dark:hover:text-red-400"
                  >
                    {busy === t.id ? "..." : "Ləğv et"}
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
