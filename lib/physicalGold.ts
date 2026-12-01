import {
  ourOfferAzn,
  type AzerGoldPrices,
} from "@/lib/azergold";
import type { GoldHoldingRow } from "@/lib/sheets";

// Physical AzerGold pieces a holder keeps at home (the Qızıl sheet tab),
// priced three ways for the /bank gold card: AzerGold's shelf price for a
// new one, AzerGold's buyback, and İsmayılBank's own buyback offer between
// the two. Nothing here touches the deposit balance or bank funding — the
// holder owns the metal outright; the card only says what it would fetch.

// Same holder-name normalization the rest of /bank matches sheet names with.
const norm = (s: string) =>
  s.trim().toLocaleLowerCase("az-AZ").replace(/\s+/g, " ");

/**
 * Products İsmayılBank has photographed locally, so the card keeps its
 * picture and name even when azergold.gift is down. Anything else falls
 * back to AzerGold's own catalog image.
 */
const KNOWN_PRODUCTS: Record<
  string,
  { kindLabel: string; weightLabel: string; image: string }
> = {
  "65": {
    kindLabel: "Qızıl külçə",
    weightLabel: "1 qr",
    image: "/images/gold/azergold-kulce-1qr.webp",
  },
};

/** "https://azergold.gift/mehsul/65" | "mehsul/65" | "65" → "65". */
export function productIdOf(ref: string): string | null {
  const s = ref.trim();
  const fromUrl = s.match(/mehsul\/(\d+)/i);
  if (fromUrl) return fromUrl[1];
  return /^\d+$/.test(s) ? s : null;
}

export type GoldHoldingLine = {
  productId: string;
  count: number;
};

/**
 * One holder's net pieces per product: buys add, negative rows (sold back)
 * subtract, products netting to zero drop out. Rows whose product cell
 * isn't an AzerGold link or id are ignored.
 */
export function buildGoldHoldings(
  holderName: string,
  rows: GoldHoldingRow[],
): GoldHoldingLine[] {
  const target = norm(holderName);
  const acc = new Map<string, GoldHoldingLine>();
  for (const r of rows) {
    if (norm(r.holderName) !== target) continue;
    const id = productIdOf(r.productRef);
    if (!id) continue;
    const line = acc.get(id) ?? { productId: id, count: 0 };
    line.count += r.count;
    acc.set(id, line);
  }
  return [...acc.values()].filter((l) => l.count > 1e-9);
}

export type PricedGoldLine = GoldHoldingLine & {
  /** "Qızıl külçə" — or the coin's design name when it has one. */
  title: string;
  /** "1 qr" — shown in gray beside the title. */
  weightLabel: string;
  /** The kind ("Qızıl sikkə") when the title is a design name, else null. */
  kindNote: string | null;
  image: string | null;
  productUrl: string;
  /** Per piece, AZN. */
  salePriceAzn: number | null;
  buybackAzn: number | null;
  ourOfferAzn: number | null;
};

export function priceGoldHoldings(
  lines: GoldHoldingLine[],
  prices: AzerGoldPrices | null,
): PricedGoldLine[] {
  return lines.map((l) => {
    const p = prices?.products[l.productId];
    const known = KNOWN_PRODUCTS[l.productId];
    const kindLabel = p?.kindLabel || known?.kindLabel || "AzerGold məhsulu";
    const weightLabel = p?.weightLabel || known?.weightLabel || "";
    // Plain bars are all called "QIZIL KÜLÇƏ"; coins carry a design name
    // ("LAÇIN") worth showing as the title.
    const design =
      p?.name && norm(p.name) !== norm(kindLabel) ? titleCase(p.name) : null;
    const salePriceAzn = p?.salePriceAzn ?? null;
    const buybackAzn =
      p?.priceKey != null ? (prices?.buyback[p.priceKey] ?? null) : null;
    return {
      ...l,
      title: design ?? kindLabel,
      weightLabel,
      kindNote: design ? kindLabel : null,
      image: known?.image ?? p?.imageUrl ?? null,
      productUrl: p?.url ?? `https://azergold.gift/mehsul/${l.productId}`,
      salePriceAzn,
      buybackAzn,
      ourOfferAzn: ourOfferAzn(salePriceAzn, buybackAzn),
    };
  });
}

/** "QARABAĞ İNCİLƏRİ" → "Qarabağ İnciləri" for display. */
function titleCase(s: string): string {
  return s
    .toLocaleLowerCase("az-AZ")
    .replace(/(^|[\s"'«(-])(\p{L})/gu, (_, pre: string, c: string) =>
      pre + c.toLocaleUpperCase("az-AZ"),
    );
}
