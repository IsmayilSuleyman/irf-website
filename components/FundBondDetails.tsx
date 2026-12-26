import { formatAzn, formatGrouped } from "@/lib/portfolio";
import { formatPolicyDate } from "@/lib/investmentPolicy";
import type { FundBondPosition, FundBondTerms } from "@/lib/fundBonds";

// A bond row's drill-down: what it pays, when, and how far along it is. The
// stock rows answer "how is the price moving"; a bond has no moving price, so
// this answers "what is coming in".

const pct2 = (f: number) => `${formatGrouped(f * 100, 2)}%`;
/** "+23,33 ₼" / "−4,10 ₼" — a price drop can outweigh the interest. */
export const signedAzn = (n: number) =>
  `${n < 0 ? "−" : "+"}${formatAzn(Math.abs(n))}`;

export function BondFact({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  tone?: "positive";
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[12px] text-black/55 dark:text-white/60">
        {label}
      </span>
      <span
        className={`num text-[13px] font-semibold ${
          tone === "positive"
            ? "text-brand-green-deep dark:text-emerald-400"
            : "text-black/85 dark:text-white/90"
        }`}
      >
        {value}
      </span>
      {note ? (
        <span className="num text-[12px] text-black/55 dark:text-white/60">
          {note}
        </span>
      ) : null}
    </div>
  );
}

export function FundBondDetails({
  terms,
  position,
  nested = false,
}: {
  terms: FundBondTerms;
  position: FundBondPosition;
  /** Inside the bond list's own panel: no second background. */
  nested?: boolean;
}) {
  const date = (iso: string) => formatPolicyDate(iso);
  return (
    <div
      className={
        nested
          ? "mt-3 pb-1"
          : "mt-3 rounded-[14px] bg-black/5 p-3.5 dark:bg-white/[0.07] sm:p-4"
      }
    >
      <div className="grid grid-cols-2 gap-x-5 gap-y-3.5 sm:grid-cols-3">
        <BondFact
          label={terms.couponRate > 0 ? "Yığılmış faiz" : "Qazanılmış gəlir"}
          value={signedAzn(position.accruedAzn)}
          note={`gündə ${formatAzn(position.dailyAzn)}`}
          tone="positive"
        />
        {position.nextCoupon ? (
          <BondFact
            label={
              position.nextCoupon.due ? "Kupon gözlənilir" : "Növbəti kupon"
            }
            value={formatAzn(position.nextCoupon.amountAzn)}
            note={date(position.nextCoupon.date)}
          />
        ) : null}
        <BondFact
          label="Əsas məbləğin qaytarılması"
          value={formatAzn(position.faceAzn)}
          note={date(terms.maturityDate)}
        />
        <BondFact
          label="İllik kupon"
          value={terms.couponRate > 0 ? pct2(terms.couponRate) : "yoxdur"}
          note={
            terms.couponRate > 0
              ? `hər ${terms.couponEveryMonths} aydan bir`
              : "gəlir qiymət fərqindən"
          }
        />
        <BondFact
          label="Alış qiyməti"
          value={pct2(terms.buyPrice)}
          note={`cəmi ${formatAzn(position.costAzn)}`}
        />
        <BondFact
          label="Son qiymət"
          value={pct2(terms.price)}
          note={date(terms.priceDate)}
        />
        {position.receivedAzn > 0 ? (
          <BondFact
            label="Alınmış kuponlar"
            value={signedAzn(position.receivedAzn)}
            note={
              terms.lastCouponPaid
                ? `sonuncu ${date(terms.lastCouponPaid)}`
                : undefined
            }
            tone="positive"
          />
        ) : null}
      </div>
      <div className="mt-4 flex flex-col gap-1.5">
        <div className="h-1.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
          <div
            className="h-full rounded-full bg-brand-green"
            style={{ width: `${position.elapsed * 100}%` }}
          />
        </div>
        <div className="num flex items-center justify-between gap-3 text-[12px] text-black/55 dark:text-white/60">
          <span>Alınıb: {date(terms.buyDate)}</span>
          <span>
            {position.daysToMaturity > 0
              ? `${formatGrouped(position.daysToMaturity, 0)} gün qalıb`
              : "müddəti bitib"}
          </span>
        </div>
      </div>
    </div>
  );
}
