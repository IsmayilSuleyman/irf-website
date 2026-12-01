import { Masked } from "@/components/Masked";
import {
  GoldLiveDot,
  GoldLiveNote,
  GoldLiveProvider,
  LiveOfferAmount,
  LiveOfferPerPiece,
  LiveOfferTotal,
} from "@/components/GoldLive";
import type { GoldLiveInit } from "@/lib/goldLive";
import { formatAzn } from "@/lib/portfolio";
import type { PricedGoldLine } from "@/lib/physicalGold";

// "Qızılım" on /bank: the AzerGold bars/coins a holder keeps at home, each
// with its picture and İsmayılBank's buyback offer set against AzerGold's
// own buyback. The holder owns the metal outright — the card says what it
// would fetch, it never enters the deposit balance. Our offer ticks with
// GLDM (components/GoldLive); AzerGold's buyback is their daily number.

/** "2026-12-01" → "01.12.2026"; anything else is shown as typed. */
function dmy(iso: string | null): string | null {
  if (!iso) return null;
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

const money = (azn: number | null) =>
  azn != null ? <Masked mask="•••• ₼">{formatAzn(azn)}</Masked> : "—";

function GoldLine({ line }: { line: PricedGoldLine }) {
  const n = line.count;
  const total = (per: number | null) => (per != null ? per * n : null);
  const buyback = total(line.buybackAzn);

  // Name on top, then the picture side by side with our offer. AzerGold's
  // buyback sits under the pair on phones and becomes a third panel in the
  // same row from md up, so the computer view uses the card's full width.
  return (
    <div>
      <p className="flex flex-wrap items-baseline gap-x-2 text-lg font-semibold tracking-[-0.01em] text-ink dark:text-white/90">
        {line.title}
        {line.weightLabel || n > 1 ? (
          <span className="num text-[15px] font-medium text-black/45 dark:text-white/50">
            {[line.weightLabel, n > 1 ? `× ${n}` : null]
              .filter(Boolean)
              .join(" ")}
          </span>
        ) : null}
      </p>
      {line.kindNote ? (
        <p className="mt-0.5 text-[12px] text-black/50 dark:text-white/55">
          {line.kindNote}
        </p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-stretch gap-3 sm:gap-x-5 md:flex-nowrap">
        {/* The product itself — AzerGold's own photo. */}
        <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-card bg-black/[0.04] dark:bg-white/[0.06] sm:h-36 sm:w-36">
          {line.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={line.image}
              alt={`${line.title} ${line.weightLabel}`.trim()}
              width={128}
              height={128}
              className="h-[5.25rem] w-[5.25rem] object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.18)] sm:h-32 sm:w-32"
            />
          ) : (
            <svg
              viewBox="0 0 24 24"
              className="h-12 w-12 text-black/50 dark:text-white/60"
              fill="currentColor"
              aria-hidden
            >
              <path d="M9 5h6l2.4 4.5H6.6L9 5Z" />
              <path d="M6.5 12.5h11L20 18H4l2.5-5.5Z" />
            </svg>
          )}
        </div>

        {/* Our offer — the headline, beside the picture. */}
        <div className="flex min-w-0 flex-1 flex-col justify-center rounded-card border border-bank-blue/20 bg-bank-blue-soft px-3.5 py-3 dark:border-blue-400/25 dark:bg-bank-blue/15 sm:px-5">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-bank-blue dark:text-blue-400 sm:text-[11px] sm:tracking-[0.16em]">
            Bizim təklifimiz
            {line.ourOfferAzn != null ? <GoldLiveDot /> : null}
          </p>
          <p className="num mt-1 text-[1.625rem] font-bold leading-tight tracking-[-0.02em] text-bank-blue dark:text-blue-300 sm:text-4xl md:text-3xl lg:text-4xl">
            <LiveOfferAmount baseOfferAzn={line.ourOfferAzn} count={n} />
          </p>
          {n > 1 && line.ourOfferAzn != null ? (
            <p className="num mt-0.5 text-[12px] text-black/50 dark:text-white/55">
              <LiveOfferPerPiece baseOfferAzn={line.ourOfferAzn} count={n} />
            </p>
          ) : null}
          {line.ourOfferAzn != null ? (
            <GoldLiveNote className="mt-1 text-[11px] text-black/45 dark:text-white/50" />
          ) : null}
        </div>

        {/* AzerGold's buyback, for comparison: a full-width row that wraps
              under the pair on phones, a neutral panel beside it from md. */}
        <dl className="basis-full text-[13px] md:flex md:min-w-0 md:flex-1 md:basis-0 md:flex-col md:justify-center md:rounded-card md:border md:border-black/10 md:bg-black/[0.03] md:px-5 md:py-3 md:dark:border-white/10 md:dark:bg-white/[0.04]">
          <div className="flex items-baseline justify-between gap-4 md:flex-col md:items-start md:gap-1">
            <dt className="text-black/60 dark:text-white/65 md:text-[11px] md:font-semibold md:uppercase md:tracking-[0.16em] md:text-black/50 md:dark:text-white/55">
              AzerGold geri alış təklifi
            </dt>
            <dd className="num font-semibold text-ink dark:text-white/90 md:text-2xl md:font-bold md:leading-tight md:tracking-[-0.02em] lg:text-3xl">
              {money(buyback)}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

export function PhysicalGoldCard({
  lines,
  pricesDateIso,
  pricesAvailable,
  live,
}: {
  lines: PricedGoldLine[];
  /** AzerGold's buyback-table date stamp. */
  pricesDateIso: string | null;
  /** false when azergold.gift couldn't be read at all. */
  pricesAvailable: boolean;
  /** GLDM anchor + price at render; null keeps the offers static. */
  live: GoldLiveInit | null;
}) {
  const offerTotal = lines.reduce(
    (s, l) => (l.ourOfferAzn != null ? s + l.ourOfferAzn * l.count : s),
    0,
  );
  const date = dmy(pricesDateIso);

  return (
    <GoldLiveProvider init={live}>
      <div className="rounded-hero border border-black/10 bg-white/90 p-6 dark:border-white/10 dark:bg-white/10 sm:p-7">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-bank-blue dark:text-blue-400">
            Qızılım
          </p>
          <p className="text-[11px] text-black/45 dark:text-white/50">
            {pricesAvailable
              ? `AzerGold qiymətləri${date ? ` · ${date}` : ""}`
              : "AzerGold qiymətləri hazırda oxunmur"}
          </p>
        </div>

        <div className="mt-5 space-y-8">
          {lines.map((l) => (
            <GoldLine key={l.productId} line={l} />
          ))}
        </div>

        {lines.length > 1 && offerTotal > 0 ? (
          <p className="mt-6 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-black/[0.06] pt-3 text-[12px] dark:border-white/10">
            <span className="text-black/50 dark:text-white/55">
              Bizim təklifimiz (cəmi)
            </span>
            <span className="num font-semibold text-ink dark:text-white/90">
              <LiveOfferTotal
                items={lines.map((l) => ({
                  baseOfferAzn: l.ourOfferAzn,
                  count: l.count,
                }))}
              />
            </span>
          </p>
        ) : null}
      </div>
    </GoldLiveProvider>
  );
}
