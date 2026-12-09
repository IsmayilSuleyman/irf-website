"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Masked } from "@/components/Masked";
import { Odometer } from "@/components/Odometer";
import { goldPollMs, liveOfferAzn, type GoldLiveInit } from "@/lib/goldLive";
import type { ExtendedMode } from "@/lib/marketHours";
import { formatAzn, formatUsd, NBSP } from "@/lib/portfolio";

// The Qızılım card's ticking figures. One provider polls /api/gold-live
// (every second while GLDM can trade, every 30s while the US market is
// closed) and every offer
// on the card rescales from it: base offer × GLDM now ÷ GLDM anchor.
// Server render and first client render use the same GLDM price, so
// hydration matches; a failed poll keeps the last price.

type GoldLiveState = {
  anchorUsd: number;
  priceUsd: number | null;
  mode: ExtendedMode | null;
};

const GoldLiveContext = createContext<GoldLiveState | null>(null);

export function GoldLiveProvider({
  init,
  children,
}: {
  /** Null when GLDM's anchor couldn't be read: offers stay static. */
  init: GoldLiveInit | null;
  children: ReactNode;
}) {
  const [quote, setQuote] = useState({
    priceUsd: init?.priceUsd ?? null,
    mode: init?.mode ?? null,
  });
  const inFlight = useRef(false);
  const enabled = init != null;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let timer: number | undefined;

    async function poll() {
      if (cancelled) return;
      if (document.visibilityState === "visible" && !inFlight.current) {
        inFlight.current = true;
        try {
          const res = await fetch("/api/gold-live", { cache: "no-store" });
          if (res.ok) {
            const j = (await res.json()) as {
              ok?: boolean;
              priceUsd?: number | null;
              mode?: ExtendedMode | null;
            };
            if (!cancelled && j.ok && Number(j.priceUsd) > 0) {
              setQuote({ priceUsd: Number(j.priceUsd), mode: j.mode ?? null });
            }
          }
        } catch {
          // keep the last price
        } finally {
          inFlight.current = false;
        }
      }
      if (!cancelled) timer = window.setTimeout(poll, goldPollMs());
    }

    timer = window.setTimeout(poll, goldPollMs());
    function onVisible() {
      if (document.visibilityState === "visible" && !cancelled) {
        window.clearTimeout(timer);
        void poll();
      }
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled]);

  return (
    <GoldLiveContext.Provider
      value={init ? { anchorUsd: init.anchorUsd, ...quote } : null}
    >
      {children}
    </GoldLiveContext.Provider>
  );
}

function useLiveOffer(baseOfferAzn: number | null): number | null {
  const live = useContext(GoldLiveContext);
  if (baseOfferAzn == null) return null;
  return live
    ? liveOfferAzn(baseOfferAzn, live.priceUsd, live.anchorUsd)
    : baseOfferAzn;
}

/** The headline: count × our live per-piece offer, rolling digit by digit. */
export function LiveOfferAmount({
  baseOfferAzn,
  count,
}: {
  baseOfferAzn: number | null;
  count: number;
}) {
  const per = useLiveOffer(baseOfferAzn);
  if (per == null) return <>—</>;
  return (
    <Masked mask="•••• ₼">
      <Odometer value={per * count} fractionDigits={2} suffix={`${NBSP}₼`} />
    </Masked>
  );
}

/** "3 ədəd × 211,50 ₼" under the headline when the holder has several. */
export function LiveOfferPerPiece({
  baseOfferAzn,
  count,
}: {
  baseOfferAzn: number | null;
  count: number;
}) {
  const per = useLiveOffer(baseOfferAzn);
  if (per == null || count <= 1) return null;
  return (
    <>
      {count} ədəd × <Masked mask="•••• ₼">{formatAzn(per)}</Masked>
    </>
  );
}

/** The card's total across every product. */
export function LiveOfferTotal({
  items,
}: {
  items: Array<{ baseOfferAzn: number | null; count: number }>;
}) {
  const live = useContext(GoldLiveContext);
  const total = items.reduce((s, it) => {
    if (it.baseOfferAzn == null) return s;
    const per = live
      ? liveOfferAzn(it.baseOfferAzn, live.priceUsd, live.anchorUsd)
      : it.baseOfferAzn;
    return s + per * it.count;
  }, 0);
  return <Masked mask="•••• ₼">{formatAzn(total)}</Masked>;
}

/** A pulsing dot while GLDM is actually trading (pre, regular, post, and
 *  the night session once GLDM has printed in it). */
export function GoldLiveDot() {
  const live = useContext(GoldLiveContext);
  if (!live || live.priceUsd == null || live.mode === "closed") return null;
  return (
    <span
      className="relative inline-flex h-1.5 w-1.5"
      title="Canlı: GLDM ilə hər saniyə yenilənir"
      aria-label="Canlı"
    >
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-60" />
      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
    </span>
  );
}

/** "GLDM $71.23 · +0,42%" — gold's move since AzerGold set its prices. */
export function GoldLiveNote({ className }: { className?: string }) {
  const live = useContext(GoldLiveContext);
  if (!live || live.priceUsd == null) return null;
  const pct = (live.priceUsd / live.anchorUsd - 1) * 100;
  const sign = pct > 0.004 ? "+" : pct < -0.004 ? "−" : "";
  const pctText = `${sign}${Math.abs(pct).toFixed(2).replace(".", ",")}%`;
  return (
    <p
      className={`num ${className ?? ""}`}
      title={`AzerGold qiymətlərindən bəri GLDM: ${formatUsd(live.anchorUsd)} → ${formatUsd(live.priceUsd)}`}
    >
      GLDM {formatUsd(live.priceUsd)} · {pctText}
    </p>
  );
}
