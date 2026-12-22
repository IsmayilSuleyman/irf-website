"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FoldCard } from "@/components/FoldCard";
import { formatAzn, formatUnits } from "@/lib/portfolio";
import type { TradeRow } from "@/lib/market";

const KIND_LABEL: Record<TradeRow["counterparty_kind"], string> = {
  p2p: "İştirakçılar arası",
  fund_buy: "Fonda satış",
  fund_sell: "Fonddan alış",
};

export function AdminSettlements({
  pending,
  defaultOpen = false,
}: {
  pending: TradeRow[];
  defaultOpen?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  const act = async (tradeId: string, action: "confirm" | "reject") => {
    setBusy(tradeId + action);
    setError(null);
    const res = await fetch("/api/admin/trades", {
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

  const sync = async () => {
    setBusy("sync");
    setError(null);
    setSyncMsg(null);
    const res = await fetch("/api/admin/sync-balances", { method: "POST" });
    const json = await res.json();
    setBusy(null);
    if (!res.ok) {
      setError(json.error ?? "Sinxronizasiya alınmadı.");
      return;
    }
    setSyncMsg(`Sinxronizasiya tamamlandı: ${json.synced ?? 0} sahib.`);
    router.refresh();
  };

  return (
    <FoldCard
      title="İdarəetmə"
      aside={
        pending.length > 0 ? (
          <span className="num font-semibold text-amber-700 dark:text-amber-400">
            {pending.length} təsdiq gözləyir
          </span>
        ) : (
          "gözləyən yoxdur"
        )
      }
      defaultOpen={defaultOpen}
    >
      <div className="flex flex-col gap-3">
      {syncMsg && <div className="text-[13px] text-brand-green-deep dark:text-emerald-400">{syncMsg}</div>}
      {error && <div className="text-[13px] text-brand-red dark:text-red-400">{error}</div>}

      {pending.length === 0 ? (
        <div className="text-[13px] text-black/55 dark:text-white/60">
          Təsdiq gözləyən uyğunlaşma yoxdur.
        </div>
      ) : (
        <div className="flex flex-col divide-y divide-[color:var(--glass-border)]">
          {pending.map((t) => (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 py-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm text-black/85 dark:text-white/90">
                  <span className="font-medium">{t.seller_name}</span>
                  {" → "}
                  <span className="font-medium">{t.buyer_name}</span>
                </span>
                <span className="text-[12px] text-black/55 dark:text-white/60">
                  <span className="num">{formatUnits(t.units)}</span> pay ·{" "}
                  <span className="num">{formatAzn(t.price)}</span> · {KIND_LABEL[t.counterparty_kind]}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => act(t.id, "confirm")}
                  disabled={busy === t.id + "confirm"}
                  className="min-h-[36px] rounded-full bg-brand-green-deep px-4 text-[12px] font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
                >
                  {busy === t.id + "confirm" ? "..." : "Təsdiqlə"}
                </button>
                <button
                  onClick={() => act(t.id, "reject")}
                  disabled={busy === t.id + "reject"}
                  className="min-h-[36px] shrink-0 rounded-full border border-black/10 px-3.5 text-[12px] font-medium text-black/60 transition hover:border-brand-red hover:text-brand-red disabled:opacity-50 dark:border-white/15 dark:text-white/65 dark:hover:text-red-400"
                >
                  {busy === t.id + "reject" ? "..." : "Rədd et"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--glass-border)] pt-3">
          <span className="text-[12px] text-black/55 dark:text-white/60">
            Hesablaşmaları yalnız admin görür.
          </span>
          <button
            onClick={sync}
            disabled={busy === "sync"}
            className="min-h-[36px] rounded-full border border-black/10 px-3.5 text-[12px] font-medium text-black/70 transition hover:border-brand-green hover:text-brand-green-deep disabled:opacity-50 dark:border-white/15 dark:text-white/75 dark:hover:text-emerald-400"
          >
            {busy === "sync" ? "Sinxronlaşır..." : "Cədvəldən sinxronla"}
          </button>
        </div>
      </div>
    </FoldCard>
  );
}
