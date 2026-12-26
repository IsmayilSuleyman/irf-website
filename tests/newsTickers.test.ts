import { describe, expect, it } from "vitest";
import {
  FUND_TICKER,
  TICKER_FIELD_MAX,
  parseTickers,
  quotedTicker,
  tickerField,
  tickerMark,
  tickerMove,
  tickerName,
  tickerPrice,
  type NewsTicker,
} from "@/lib/newsTickers";

const usd = (price: number | null, dayPct: number | null): NewsTicker => ({
  symbol: "NBIS",
  price,
  currency: "usd",
  dayPct,
});

describe("parseTickers", () => {
  it("reads İRF however it is typed", () => {
    // The dotted İ used to be dropped as "not a ticker letter": İRF → RF.
    for (const typed of ["İRF", "IRF", "irf", "ırf", " İrf "]) {
      expect(parseTickers(typed), typed).toEqual([FUND_TICKER]);
    }
  });

  it("keeps two tickers apart instead of gluing them", () => {
    expect(parseTickers("BTC-USD, İRF")).toEqual(["BTC-USD", "IRF"]);
    expect(parseTickers("ibit spy")).toEqual(["IBIT", "SPY"]);
    expect(parseTickers("NBIS;GC=F/^GSPC")).toEqual(["NBIS", "GC=F", "^GSPC"]);
  });

  it("drops repeats, signs and leftovers", () => {
    expect(parseTickers("$NBIS, nbis, -, 123, ,")).toEqual(["NBIS"]);
    expect(parseTickers("")).toEqual([]);
    expect(parseTickers(null)).toEqual([]);
  });

  it("round-trips through the field, with İRF spelled as he writes it", () => {
    const field = tickerField(parseTickers("btc-usd,irf"));
    expect(field).toBe("BTC-USD, İRF");
    expect(parseTickers(field)).toEqual(["BTC-USD", "IRF"]);
  });

  it("fits a Yahoo pair and İRF into the column", () => {
    expect(parseTickers("BTC-USD, İRF").join(",").length).toBeLessThanOrEqual(TICKER_FIELD_MAX);
  });
});

describe("the chip's texts", () => {
  it("names what the symbol alone doesn't say", () => {
    expect(tickerName("IRF")).toBe("İRF");
    expect(tickerName("BTC-USD")).toBe("Bitcoin");
    expect(tickerName("GC=F")).toBe("Qızıl");
    expect(tickerName("NBIS")).toBe("NBIS");
  });

  it("prices İRF in manat and the rest in dollars", () => {
    expect(tickerPrice({ symbol: "IRF", price: 1234.5, currency: "azn", dayPct: null })).toBe(
      "1.234,50₼",
    );
    expect(tickerPrice(usd(91.2, null))).toBe("91,20$");
    expect(tickerPrice(usd(null, null))).toBe("");
  });

  it("signs the move both ways", () => {
    expect(tickerMove(usd(1, 0.0124))).toBe("▲ +1,24%");
    expect(tickerMove(usd(1, -0.0218))).toBe("▼ −2,18%");
    expect(tickerMove(usd(1, null))).toBe("");
  });

  it("gives İRF the fund's mark and companies their own logo", () => {
    expect(tickerMark("IRF")).toBe("irf");
    expect(tickerMark("BTC-USD")).toBe("btc");
    expect(tickerMark("NBIS")).toBeNull();
  });
});

describe("quotedTicker", () => {
  const quote = { priceUsd: 100, prevCloseUsd: 80, extPriceUsd: null, sessionMode: null };

  it("measures the day against the last close", () => {
    expect(quotedTicker("NBIS", quote)).toEqual({
      symbol: "NBIS",
      price: 100,
      currency: "usd",
      dayPct: 0.25,
    });
  });

  it("prefers the live session's price", () => {
    const t = quotedTicker("NBIS", { ...quote, extPriceUsd: 88, sessionMode: "pre" });
    expect(t.price).toBe(88);
    expect(t.dayPct).toBeCloseTo(0.1);
  });

  it("has no price for a symbol without a quote", () => {
    expect(quotedTicker("XQZQZ", undefined)).toMatchObject({ price: null, dayPct: null });
  });
});
