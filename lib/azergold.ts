import { unstable_cache } from "next/cache";

// AzerGold's retail shop (azergold.gift) publishes the two prices İsmayılBank
// quotes its own gold buyback against: the catalog SALE price of each
// product (/mehsullar — what a new bar or coin costs today) and the BUYBACK
// price per product kind + weight (/geri-alis — what AzerGold pays to take
// one back). Both pages are server-rendered HTML, so one plain fetch each
// and a forgiving parse read them; nothing here needs a browser.

export const AZERGOLD_ORIGIN = "https://azergold.gift";

export type AzerGoldProduct = {
  /** Catalog id — azergold.gift/mehsul/65 → "65". */
  id: string;
  /** The product's own name — "QIZIL KÜLÇƏ", or a coin's design ("LAÇIN"). */
  name: string;
  /** Kind as AzerGold labels it: "Qızıl külçə", "Qızıl sikkə", … */
  kindLabel: string;
  /** "1 qr", "1 oz", … */
  weightLabel: string;
  /** kind + weight, the key the buyback table is priced by. */
  priceKey: string | null;
  salePriceAzn: number | null;
  /** Absolute image URL, when the card carries one. */
  imageUrl: string | null;
  url: string;
};

export type AzerGoldPrices = {
  /** The buyback table's own date stamp (ISO), when AzerGold prints one. */
  buybackDateIso: string | null;
  /** priceKey → AZN AzerGold pays for ONE piece. */
  buyback: Record<string, number>;
  /** Catalog id → product. */
  products: Record<string, AzerGoldProduct>;
};

// ── Parsing ────────────────────────────────────────────────────────────────

const AZ_FOLD: Record<string, string> = {
  ə: "e",
  ı: "i",
  ö: "o",
  ü: "u",
  ş: "s",
  ç: "c",
  ğ: "g",
};

/** "Qızıl külçə" → "qizil kulce": lowercase, Azerbaijani letters to ASCII. */
export function foldAz(s: string): string {
  return s
    .toLocaleLowerCase("az-AZ")
    .replace(/[əıöüşçğ]/g, (c) => AZ_FOLD[c] ?? c)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeEntities(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Inner HTML → plain one-line text. */
function textOf(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * "203 ₼" / "₼ 4,415.00" / "2029.99" / "1.015,50" → number. Both pages use
 * a dot for decimals today and a comma for thousands in the catalog; a
 * lone comma that isn't a thousands group reads as a decimal comma.
 */
export function parseAznPrice(raw: string): number | null {
  let s = raw.replace(/[₼\s ]/g, "").replace(/AZN/gi, "");
  if (!/\d/.test(s)) return null;
  if (s.includes(".") && s.includes(",")) {
    // Whichever separator comes last is the decimal one.
    s =
      s.lastIndexOf(",") > s.lastIndexOf(".")
        ? s.replace(/\./g, "").replace(",", ".")
        : s.replace(/,/g, "");
  } else if (s.includes(",")) {
    s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  }
  const n = Number(s.replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** "1 qr" / "1-qr" / "2,5 q" / "1 oz" → "1qr" / "2.5qr" / "1oz". */
export function weightKey(raw: string): string | null {
  const m = foldAz(raw).match(/(\d+(?:[.,]\d+)?)\s*-?\s*(qr|q|g|gr|oz|unsiya)\b/);
  if (!m) return null;
  const value = Number(m[1].replace(",", "."));
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = m[2] === "oz" || m[2] === "unsiya" ? "oz" : "qr";
  return `${value}${unit}`;
}

/** "Qızıl külçə" + "1 qr" → "qizil-kulce|1qr" (null when either is unreadable). */
export function priceKeyOf(kindLabel: string, weightLabel: string): string | null {
  const kind = foldAz(kindLabel).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const w = weightKey(weightLabel);
  return kind && w ? `${kind}|${w}` : null;
}

function absoluteUrl(src: string): string {
  if (/^https?:\/\//i.test(src)) return src;
  return `${AZERGOLD_ORIGIN}/${src.replace(/^\/+/, "")}`;
}

/**
 * The /geri-alis page: one small table per product, rows of
 * `<td data-label="Məhsulun adı">`, `"Çəki"`, `"Qiymət"`. Cells are found by
 * their data-label, not their position, and the date comes from the
 * "Cari gerialış qiymətləri DD.MM.YYYY" heading.
 */
export function parseBuybackPage(html: string): {
  dateIso: string | null;
  buyback: Record<string, number>;
} {
  const buyback: Record<string, number> = {};
  for (const row of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells: Record<string, string> = {};
    for (const td of row[1].matchAll(/<td\b([^>]*)>([\s\S]*?)<\/td>/gi)) {
      const label = td[1].match(/data-label="([^"]*)"/i)?.[1];
      if (label) cells[foldAz(decodeEntities(label))] = textOf(td[2]);
    }
    const name = cells["mehsulun adi"];
    const weight = cells["ceki"];
    const price = cells["qiymet"];
    if (!name || !weight || !price) continue;
    const key = priceKeyOf(name, weight);
    const azn = parseAznPrice(price);
    if (key && azn != null) buyback[key] = azn;
  }
  const d = html.match(
    /geri\s*al[ıi][şs]\s+qiym[əe]tl[əe]ri[\s\S]{0,300}?(\d{2})\.(\d{2})\.(\d{4})/i,
  );
  const dateIso = d ? `${d[3]}-${d[2]}-${d[1]}` : null;
  return { dateIso, buyback };
}

/**
 * The /mehsullar catalog: one card per product, each opening with a
 * `data-category="…"` attribute, then the /mehsul/<id> link, the image,
 * `.product-price`, `.product-name` and `.product-weight` ("Qızıl külçə •
 * 1 qr"). Every card is cut at the next card's data-category, so a field a
 * card lacks can never be borrowed from its neighbour.
 */
export function parseCatalogPage(html: string): Record<string, AzerGoldProduct> {
  const products: Record<string, AzerGoldProduct> = {};
  const starts = [...html.matchAll(/data-category="/g)].map((m) => m.index ?? 0);
  for (let i = 0; i < starts.length; i++) {
    const card = html.slice(starts[i], starts[i + 1] ?? html.length);
    const href = card.match(/href="([^"]*\/mehsul\/(\d+))"/i);
    if (!href) continue;
    const id = href[2];
    const img = card.match(/<img\b[^>]*\bsrc="([^"]+)"/i)?.[1] ?? null;
    const priceHtml = card.match(
      /class="product-price[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    )?.[1];
    const nameHtml = card.match(
      /class="product-name[^"]*"[^>]*>([\s\S]*?)<\/(?:p|a|h\d|span)>/i,
    )?.[1];
    const weightHtml = card.match(
      /class="product-weight[^"]*"[^>]*>([\s\S]*?)<\/span>/i,
    )?.[1];
    const weightText = weightHtml ? textOf(weightHtml) : "";
    // "Qızıl külçə • 1 qr" — kind before the bullet, weight after it.
    const [kindPart, weightPart] = weightText.split(/\s*[•·]\s*/);
    const kindLabel = kindPart?.trim() ?? "";
    const weightLabel = weightPart?.trim() ?? "";
    products[id] = {
      id,
      name: nameHtml ? textOf(nameHtml) : "",
      kindLabel,
      weightLabel,
      priceKey: kindLabel && weightLabel ? priceKeyOf(kindLabel, weightLabel) : null,
      salePriceAzn: priceHtml ? parseAznPrice(textOf(priceHtml)) : null,
      imageUrl: img ? absoluteUrl(decodeEntities(img)) : null,
      url: absoluteUrl(decodeEntities(href[1])),
    };
  }
  return products;
}

/**
 * İsmayılBank's own buyback offer for one piece: halfway between what a new
 * one costs at AzerGold and what AzerGold would pay for it — the holder gets
 * more than AzerGold's buyback, a buyer pays less than AzerGold's shelf
 * price. Rounded to the qəpik. Null when either side is unknown.
 */
export function ourOfferAzn(
  salePriceAzn: number | null,
  buybackAzn: number | null,
): number | null {
  if (salePriceAzn == null || buybackAzn == null) return null;
  return Math.round(((salePriceAzn + buybackAzn) / 2) * 100) / 100;
}

// ── Fetching ───────────────────────────────────────────────────────────────

async function fetchPage(path: string): Promise<string> {
  const res = await fetch(`${AZERGOLD_ORIGIN}${path}`, {
    // A plain browser-style UA: the site sits behind Cloudflare.
    headers: { "user-agent": "Mozilla/5.0", accept: "text/html" },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`azergold ${path} → HTTP ${res.status}`);
  return res.text();
}

// Hour-long shared cache: AzerGold re-prices once a day. A failed or empty
// read THROWS so it is never cached as "no prices" — the stale entry keeps
// serving while the next revalidation retries.
const getCachedAzerGoldPrices = unstable_cache(
  async (): Promise<AzerGoldPrices> => {
    const [buybackHtml, catalogHtml] = await Promise.all([
      fetchPage("/geri-alis"),
      fetchPage("/mehsullar"),
    ]);
    const { dateIso, buyback } = parseBuybackPage(buybackHtml);
    const products = parseCatalogPage(catalogHtml);
    if (Object.keys(buyback).length === 0 || Object.keys(products).length === 0) {
      throw new Error("azergold: page layout changed — nothing parsed");
    }
    return { buybackDateIso: dateIso, buyback, products };
  },
  ["azergold-prices-v1"],
  { revalidate: 3600, tags: ["azergold"] },
);

let lastGood: AzerGoldPrices | null = null;

/**
 * Today's AzerGold prices, or null when the site can't be read — the gold
 * card then still shows the holding, just without prices. Capped at 4.5s so
 * a slow azergold.gift never holds the bank page hostage; the cache fill
 * carries on in the background for the next render.
 */
export async function getAzerGoldPrices(): Promise<AzerGoldPrices | null> {
  try {
    const prices = await Promise.race([
      getCachedAzerGoldPrices(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("azergold timeout")), 4500),
      ),
    ]);
    lastGood = prices;
    return prices;
  } catch (err) {
    console.error("[azergold] price read failed:", err);
    return lastGood;
  }
}
