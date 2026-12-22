"use client";

import { useState } from "react";
import { PillSwitch } from "@/components/PillSwitch";
import { MyOrders } from "@/components/market/MyOrders";
import { MyMatches } from "@/components/market/MyMatches";
import type { OrderRow, TradeRow } from "@/lib/market";

type Tab = "orders" | "matches";

/** Sifarişlərim and Uyğunlaşmalarım in one card, a tab each. */
export function MyActivity({
  orders,
  trades,
  userId,
  holderName,
}: {
  orders: OrderRow[];
  trades: TradeRow[];
  userId: string;
  holderName: string | null;
}) {
  const [tab, setTab] = useState<Tab>("orders");
  const matches = trades.filter((t) => t.status !== "cancelled");
  const waiting = matches.filter((t) => t.status === "pending").length;
  const active = orders.filter(
    (o) => o.status === "open" || o.status === "partial",
  ).length;
  const info =
    tab === "orders"
      ? active > 0
        ? `${active} aktiv sifariş`
        : null
      : waiting > 0
        ? `${waiting} təsdiq gözləyir`
        : null;

  return (
    <section className="glass flex flex-col gap-2 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <PillSwitch
          label="Siyahı"
          value={tab}
          onChange={setTab}
          options={[
            { key: "orders", label: "Sifarişlərim" },
            {
              key: "matches",
              label: waiting > 0 ? `Uyğunlaşmalarım · ${waiting}` : "Uyğunlaşmalarım",
            },
          ]}
        />
        {info ? (
          <span className="num text-[12px] text-black/55 dark:text-white/60">
            {info}
          </span>
        ) : null}
      </div>
      {/* Both stay mounted so a pending cancel or its error survives a tab
          switch. */}
      <div hidden={tab !== "orders"}>
        <MyOrders orders={orders} />
      </div>
      <div hidden={tab !== "matches"}>
        <MyMatches trades={matches} userId={userId} holderName={holderName} />
      </div>
    </section>
  );
}
