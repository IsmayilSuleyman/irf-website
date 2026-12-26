import { ASSET_ICONS } from "@/components/assetIcons";
import { HoldingLogo } from "@/components/HoldingLogo";
import { tickerMark } from "@/lib/newsTickers";

/**
 * The logo beside a ticker: the fund's cross for İRF, the app's own marks
 * for Bitcoin, the metals and the indices, the company's logo otherwise.
 */
export function TickerLogo({ symbol }: { symbol: string }) {
  const mark = tickerMark(symbol);
  if (!mark) return <HoldingLogo symbol={symbol} className="h-4 w-4" />;
  return (
    <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center">
      {ASSET_ICONS[mark]}
    </span>
  );
}
