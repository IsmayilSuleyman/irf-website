"use client";

import { formatAzn, formatUnits } from "@/lib/portfolio";
import type { Side } from "@/components/market/OrderTicket";
import type { BookLevel, MarketStatus } from "@/lib/market";

type Order = { units: number; holderName: string };
type Level = {
  price: number;
  side: Side;
  fund: boolean;
  units: number | null; // null = unlimited (fund buyback)
  orders: Order[];
};

function aggregate(levels: BookLevel[], side: Side): Level[] {
  const byPrice = new Map<number, Level>();
  for (const l of levels) {
    if (l.side !== side) continue;
    const e = byPrice.get(l.price) ?? {
      price: l.price,
      side,
      fund: false,
      units: 0,
      orders: [],
    };
    e.units = (e.units ?? 0) + l.units;
    e.orders.push({ units: l.units, holderName: l.holderName });
    byPrice.set(l.price, e);
  }
  return [...byPrice.values()];
}

/**
 * Sifarişlər kitabçası as a price list: sellers on top (dearest first), the
 * current price between, buyers below. Every row says who stands behind the
 * price, and tapping it writes that price into the order form.
 */
export function OrderBook({
  book,
  status,
  onPick,
}: {
  book: BookLevel[];
  status: MarketStatus;
  onPick: (side: Side, price: number) => void;
}) {
  const fundSellActive = status.fund_sell_capacity > 0;

  // The Fund is always-on liquidity, so its quotes stand in the list too:
  // it buys back at Satış, and sells at Alış while it has capacity.
  const sellers: Level[] = [
    ...(fundSellActive
      ? [
          {
            price: status.alis,
            side: "sell" as const,
            fund: true,
            units: status.fund_sell_capacity,
            orders: [],
          },
        ]
      : []),
    ...aggregate(book, "sell"),
  ].sort((a, b) => b.price - a.price);
  const buyers: Level[] = [
    {
      price: status.satis,
      side: "buy" as const,
      fund: true,
      units: null,
      orders: [],
    },
    ...aggregate(book, "buy"),
  ].sort((a, b) => b.price - a.price);

  return (
    <section className="glass flex min-w-0 flex-col gap-3 p-4 sm:p-6">
      <div>
        <h2 className="card-label">Sifarişlər kitabçası</h2>
        <p className="mt-1.5 text-[12px] leading-relaxed text-black/55 dark:text-white/60">
          Qiymətə toxunun — sifarişinizə yazılsın.
        </p>
      </div>

      <GroupLabel>Satanlar</GroupLabel>
      {sellers.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {sellers.map((l) => (
            <LevelRow key={`${l.fund}-${l.price}`} level={l} onPick={onPick} />
          ))}
        </ul>
      ) : null}
      {fundSellActive ? null : (
        <p className="px-2 text-[12px] sm:px-3 text-black/55 dark:text-white/60">
          Fond hazırda satmır.
        </p>
      )}

      <div className="flex items-center gap-3 px-3">
        <span className="h-px flex-1 bg-black/10 dark:bg-white/15" />
        <span className="text-[12px] text-black/60 dark:text-white/65">
          Hazırki{" "}
          <span className="num font-semibold text-black/85 dark:text-white/90">
            {formatAzn(status.unit_price)}
          </span>
        </span>
        <span className="h-px flex-1 bg-black/10 dark:bg-white/15" />
      </div>

      <GroupLabel>Alanlar</GroupLabel>
      <ul className="flex flex-col gap-1">
        {buyers.map((l) => (
          <LevelRow key={`${l.fund}-${l.price}`} level={l} onPick={onPick} />
        ))}
      </ul>

      {book.length === 0 ? (
        <p className="px-2 text-[12px] sm:px-3 text-black/55 dark:text-white/60">
          Hələ iştirakçı sifarişi yoxdur.
        </p>
      ) : null}
    </section>
  );
}

function GroupLabel({ children }: { children: string }) {
  return (
    <h3 className="-mb-1.5 px-2 sm:px-3 text-[12px] font-semibold text-black/60 dark:text-white/65">
      {children}
    </h3>
  );
}

function LevelRow({
  level,
  onPick,
}: {
  level: Level;
  onPick: (side: Side, price: number) => void;
}) {
  const buying = level.side === "buy";
  const tone = buying
    ? "text-brand-green-deep dark:text-emerald-400"
    : "text-brand-red dark:text-red-400";
  const orders = [...level.orders].sort((a, b) => b.units - a.units);
  const units = level.units == null ? "limitsiz" : `${formatUnits(level.units)} pay`;
  const action = buying ? "sat" : "al";

  return (
    <li>
      <button
        type="button"
        onClick={() => onPick(buying ? "sell" : "buy", level.price)}
        aria-label={`${formatAzn(level.price)} qiyməti ilə ${action} — ${
          level.fund ? "Fond" : `${orders.length} sifariş`
        }, ${units}`}
        className={`flex min-h-[48px] w-full items-center gap-2 rounded-xl px-2 py-2 sm:gap-3 sm:px-3 text-left transition hover:bg-black/5 dark:hover:bg-white/10 ${
          level.fund ? "bg-black/[0.035] dark:bg-white/[0.06]" : ""
        }`}
      >
        <span className={`num w-[70px] shrink-0 whitespace-nowrap text-[15px] font-semibold ${tone}`}>
          {formatAzn(level.price)}
        </span>
        <span className="min-w-0 flex-1 text-[13px] leading-snug text-black/85 dark:text-white/90">
          {level.fund ? (
            <>
              {buying ? "Fonda satış" : "Fonddan alış"}
              <span className="block text-[12px] text-black/55 dark:text-white/60">
                {buying
                  ? "Fond bu qiymətə həmişə geri alır"
                  : "Fond bu qiymətə satır"}
              </span>
            </>
          ) : (
            orders.map((o, i) => (
              <span key={i} className="block break-words">
                {o.holderName || "Naməlum"}
                {orders.length > 1 ? (
                  <span className="num whitespace-nowrap text-[12px] text-black/55 dark:text-white/60">
                    {" "}
                    · {formatUnits(o.units)} pay
                  </span>
                ) : null}
              </span>
            ))
          )}
        </span>
        <span className="num shrink-0 whitespace-nowrap text-[13px] text-black/60 dark:text-white/65">
          {units}
        </span>
      </button>
    </li>
  );
}
