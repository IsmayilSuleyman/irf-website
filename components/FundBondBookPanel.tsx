"use client";

import { useState } from "react";
import { BondFact, FundBondDetails, signedAzn } from "@/components/FundBondDetails";
import { formatPolicyDate } from "@/lib/investmentPolicy";
import { formatAzn, formatGrouped } from "@/lib/portfolio";
import { purchaseYield, type FundBondBook } from "@/lib/fundBonds";

// The drill-down of the single "İstiqrazlar" row: the figures of all bonds
// together, the years the money comes back, then each bond on its own line.

const pct2 = (f: number) => `${formatGrouped(f * 100, 2)}%`;

export function FundBondBookPanel({ book }: { book: FundBondBook }) {
  const [open, setOpen] = useState<number | null>(null);
  const biggest = Math.max(...book.maturities.map((m) => m.amountAzn));
  const next = book.nextCoupon;
  return (
    <div className="mt-3 flex flex-col gap-5 rounded-[14px] bg-black/5 p-3.5 dark:bg-white/[0.07] sm:p-4">
      <div className="grid grid-cols-2 gap-x-5 gap-y-3.5 sm:grid-cols-3">
        {book.avgYield != null ? (
          <BondFact
            label="Orta illik gəlirlik"
            value={pct2(book.avgYield)}
            note="sona qədər saxlanılsa"
          />
        ) : null}
        <BondFact
          label="Yığılmış faiz"
          value={signedAzn(book.accruedAzn)}
          note={`gündə ${formatAzn(book.dailyAzn)}`}
          tone="positive"
        />
        {next ? (
          <BondFact
            label={next.due ? "Kupon gözlənilir" : "Növbəti kupon"}
            value={formatAzn(next.amountAzn)}
            note={`${formatPolicyDate(next.date)} · ${
              next.names.length === 1
                ? next.names[0]
                : `${next.names.length} istiqraz`
            }`}
          />
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <h4 className="text-[12px] text-black/55 dark:text-white/60">
          Əsas məbləğin qaytarılması, illər üzrə
        </h4>
        <ul className="flex flex-col gap-1.5">
          {book.maturities.map((m) => (
            <li
              key={m.year}
              className="num grid grid-cols-[36px_1fr_84px] items-center gap-2 text-[12px]"
            >
              <span className="text-black/70 dark:text-white/75">{m.year}</span>
              <span className="h-1.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                <span
                  className="block h-full rounded-full bg-brand-green"
                  style={{ width: `${(m.amountAzn / biggest) * 100}%` }}
                />
              </span>
              <span className="text-right font-semibold text-black/85 dark:text-white/90">
                {formatAzn(m.amountAzn)}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <ul className="flex flex-col divide-y divide-[color:var(--glass-border)]">
        {/* By position, not name: the same bond bought twice is two lots. */}
        {book.lots.map((lot, i) => {
          const isOpen = open === i;
          const y = purchaseYield(lot.terms);
          const change = lot.position.changePct;
          return (
            <li key={i} className="py-2.5 first:pt-0 last:pb-0">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : i)}
                className="flex w-full items-start justify-between gap-3 text-left"
              >
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="flex items-center gap-1.5 text-[13px] font-semibold text-black/85 dark:text-white/90">
                    {lot.name}
                    <svg
                      viewBox="0 0 24 24"
                      aria-hidden
                      className={`h-3 w-3 shrink-0 fill-none stroke-current stroke-2 text-black/35 transition-transform dark:text-white/40 ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </span>
                  <span className="num text-[12px] text-black/55 dark:text-white/60">
                    {y != null ? `${pct2(y)} gəlirlik · ` : ""}
                    <span className="whitespace-nowrap">
                      {formatPolicyDate(lot.terms.maturityDate)}
                    </span>
                  </span>
                </span>
                <span className="num flex shrink-0 flex-col items-end gap-0.5">
                  <span className="text-[13px] font-semibold text-black/85 dark:text-white/90">
                    {formatAzn(lot.position.valueAzn)}
                  </span>
                  {change != null ? (
                    <span
                      className={`text-[12px] font-medium ${
                        change >= 0
                          ? "text-brand-green-deep dark:text-emerald-400"
                          : "text-brand-red dark:text-red-400"
                      }`}
                    >
                      {change >= 0 ? "+" : "−"}
                      {formatGrouped(Math.abs(change) * 100, 2)}%
                    </span>
                  ) : null}
                </span>
              </button>
              {isOpen ? (
                <FundBondDetails
                  terms={lot.terms}
                  position={lot.position}
                  nested
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
