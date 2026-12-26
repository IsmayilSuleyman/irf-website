import { BondFact, signedAzn } from "@/components/FundBondDetails";
import { formatPolicyDate } from "@/lib/investmentPolicy";
import { formatAzn, formatGrouped } from "@/lib/portfolio";
import type { FundDepositBook } from "@/lib/fundDeposits";

// The drill-down of the "Depozitlər" row: all deposits together, then one
// line per bank. A deposit has no price, so there is nothing to chart.

const pct2 = (f: number) => `${formatGrouped(f * 100, 2)}%`;

export function FundDepositPanel({ book }: { book: FundDepositBook }) {
  return (
    <div className="mt-3 flex flex-col gap-5 rounded-[14px] bg-black/5 p-3.5 dark:bg-white/[0.07] sm:p-4">
      <div className="grid grid-cols-2 gap-x-5 gap-y-3.5 sm:grid-cols-3">
        <BondFact
          label="Əsas məbləğ"
          value={formatAzn(book.countedAzn)}
          note={
            book.shareSaleAzn > 0
              ? `pay satışından ${formatAzn(book.shareSaleAzn)} daxil deyil`
              : undefined
          }
        />
        <BondFact
          label="Orta illik faiz"
          value={pct2(book.avgRate)}
          note="məbləğə görə orta"
        />
        <BondFact
          label="Yığılmış faiz"
          value={
            book.accruedAzn > 0 ? signedAzn(book.accruedAzn) : formatAzn(0)
          }
          note={`gündə ${formatAzn(book.dailyAzn)}`}
          tone={book.accruedAzn > 0 ? "positive" : undefined}
        />
      </div>
      <ul className="flex flex-col divide-y divide-[color:var(--glass-border)]">
        {book.lots.map((d, i) => (
          <li
            // By position: two deposits at one bank are two lines.
            key={i}
            className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
          >
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[13px] font-semibold text-black/85 dark:text-white/90">
                {d.bank}
              </span>
              <span className="num text-[12px] text-black/55 dark:text-white/60">
                {d.rate > 0 ? `illik ${pct2(d.rate)}` : "faizsiz"}
                {" · "}
                <span className="whitespace-nowrap">
                  {d.maturityDate == null
                    ? "müddətsiz"
                    : d.daysToMaturity === 0
                      ? "müddəti bitib"
                      : formatPolicyDate(d.maturityDate)}
                </span>
              </span>
            </span>
            <span className="num flex shrink-0 flex-col items-end gap-0.5">
              <span className="text-[13px] font-semibold text-black/85 dark:text-white/90">
                {formatAzn(d.valueAzn)}
              </span>
              {d.accruedAzn > 0 ? (
                <span className="text-[12px] font-medium text-brand-green-deep dark:text-emerald-400">
                  {signedAzn(d.accruedAzn)} faiz
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
