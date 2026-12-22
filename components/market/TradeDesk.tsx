"use client";

import { useRef, useState } from "react";
import { OrderTicket, type Side } from "@/components/market/OrderTicket";
import { OrderBook } from "@/components/market/OrderBook";
import type { BookLevel, MarketStatus } from "@/lib/market";

/**
 * The order form and the order book share one draft order: tapping a price
 * in the book writes it into the form, on the side that can trade with it
 * (a buyer's price is one to sell at, and the other way round).
 */
export function TradeDesk({
  status,
  book,
  availableToSell,
}: {
  status: MarketStatus;
  book: BookLevel[];
  availableToSell: number;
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
        <OrderTicket
          status={status}
          availableToSell={availableToSell}
          side={side}
          onSide={setSide}
          price={price}
          onPrice={setPrice}
        />
      </div>
      <OrderBook book={book} status={status} onPick={pick} />
    </div>
  );
}
