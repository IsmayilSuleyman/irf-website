"use client";

import { formatAzn, formatUnits } from "@/lib/portfolio";
import type { Side } from "@/components/bonds/BondTicket";
import type { BondBookLevel, BondSeries } from "@/lib/bonds";

type Order = { units: number; holderName: string };
type Level = {
  price: number;
  side: Side;
  /** The bank's unsold primary issue. */
  bank: boolean;
  units: number;
  orders: Order[];
};

function aggregate(levels: BondBookLevel[], side: Side): Level[] {
  const byPrice = new Map<number, Level>();
  for (const l of levels) {
    if (l.side !== side) continue;
    const e = byPrice.get(l.price) ?? {
      price: l.price,
      side,
      bank: false,
      units: 0,
      orders: [],
    };
    e.units += l.units;
    e.orders.push({ units: l.units, holderName: l.holderName });
    byPrice.set(l.price, e);
  }
  return [...byPrice.values()];
}

/**
 * The bond order book as a price list, like Bazar's: sellers on top (dearest
 * first), the nominal between, buyers below. Every row says who stands behind
 * the price, and tapping it writes that price into the order form.
 */
export function BondBook({
  series,
  book,
  onPick,
}: {
  series: BondSeries;
  book: BondBookLevel[];
  onPick: (side: Side, price: number) => void;
}) {
  const primaryOpen = series.status === "active" && series.primary_available > 0;
  const sellers: Level[] = [
    ...(primaryOpen
      ? [
          {
            price: series.issue_price_azn,
            side: "sell" as const,
            bank: true,
            units: series.primary_available,
            orders: [],
          },
        ]
      : []),
    ...aggregate(book, "sell"),
  ].sort((a, b) => b.price - a.price);
  const buyers = aggregate(book, "buy").sort((a, b) => b.price - a.price);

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
            <LevelRow key={`${l.bank}-${l.price}`} level={l} onPick={onPick} />
          ))}
        </ul>
      ) : null}
      {primaryOpen ? null : (
        <Note>
          İlkin buraxılış ({formatAzn(series.issue_price_azn)}) bitib.
        </Note>
      )}

      <div className="flex items-center gap-3 px-3">
        <span className="h-px flex-1 bg-black/10 dark:bg-white/15" />
        <span className="text-[12px] text-black/60 dark:text-white/65">
          Nominal{" "}
          <span className="num font-semibold text-black/85 dark:text-white/90">
            {formatAzn(series.face_value_azn)}
          </span>
        </span>
        <span className="h-px flex-1 bg-black/10 dark:bg-white/15" />
      </div>

      <GroupLabel>Alanlar</GroupLabel>
      {buyers.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {buyers.map((l) => (
            <LevelRow key={l.price} level={l} onPick={onPick} />
          ))}
        </ul>
      ) : (
        <Note>Hələ alış sifarişi yoxdur.</Note>
      )}
    </section>
  );
}

function GroupLabel({ children }: { children: string }) {
  return (
    <h3 className="-mb-1.5 px-2 text-[12px] font-semibold text-black/60 dark:text-white/65 sm:px-3">
      {children}
    </h3>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-2 text-[12px] text-black/55 dark:text-white/60 sm:px-3">
      {children}
    </p>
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
  const orders = [...level.orders].sort((a, b) => b.units - a.units);
  const units = `${formatUnits(level.units)} ədəd`;

  return (
    <li>
      <button
        type="button"
        onClick={() => onPick(buying ? "sell" : "buy", level.price)}
        aria-label={`${formatAzn(level.price)} qiyməti ilə ${
          buying ? "sat" : "al"
        } — ${level.bank ? "Bank" : `${orders.length} sifariş`}, ${units}`}
        className={`flex min-h-[48px] w-full items-center gap-2 rounded-xl px-2 py-2 text-left transition hover:bg-black/5 dark:hover:bg-white/10 sm:gap-3 sm:px-3 ${
          level.bank ? "bg-black/[0.035] dark:bg-white/[0.06]" : ""
        }`}
      >
        <span
          className={`num w-[78px] shrink-0 whitespace-nowrap text-[15px] font-semibold ${
            buying
              ? "text-brand-green-deep dark:text-emerald-400"
              : "text-brand-red dark:text-red-400"
          }`}
        >
          {formatAzn(level.price)}
        </span>
        <span className="min-w-0 flex-1 text-[13px] leading-snug text-black/85 dark:text-white/90">
          {level.bank ? (
            <>
              Bankdan alış
              <span className="block text-[12px] text-black/55 dark:text-white/60">
                İlkin buraxılış
              </span>
            </>
          ) : (
            orders.map((o, i) => (
              <span key={i} className="block break-words">
                {o.holderName || "Naməlum"}
                {orders.length > 1 ? (
                  <span className="num whitespace-nowrap text-[12px] text-black/55 dark:text-white/60">
                    {" "}
                    · {formatUnits(o.units)} ədəd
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
