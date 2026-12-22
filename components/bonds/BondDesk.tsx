"use client";

import { useRef, useState } from "react";
import { BondBook } from "@/components/bonds/BondBook";
import { BondTicket, type Side } from "@/components/bonds/BondTicket";
import type { BondBookLevel, BondSeries } from "@/lib/bonds";

/** The bond order form and book share one draft order, as on Bazar. */
export function BondDesk({
  series,
  book,
}: {
  series: BondSeries;
  book: BondBookLevel[];
}) {
  const [side, setSide] = useState<Side>("buy");
  const [price, setPrice] = useState("");
  const ticketRef = useRef<HTMLDivElement>(null);

  const pick = (nextSide: Side, nextPrice: number) => {
    setSide(nextSide);
    setPrice(String(nextPrice));
    // Phones stack the form above the book, so bring it back into view.
    const el = ticketRef.current;
    if (el && el.getBoundingClientRect().top < 0) {
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
      <div ref={ticketRef} className="min-w-0 scroll-mt-24">
        <BondTicket
          series={series}
          side={side}
          onSide={setSide}
          price={price}
          onPrice={setPrice}
        />
      </div>
      <BondBook series={series} book={book} onPick={pick} />
    </div>
  );
}
