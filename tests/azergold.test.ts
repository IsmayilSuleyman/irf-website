import { describe, expect, it } from "vitest";
import {
  ourOfferAzn,
  parseAznPrice,
  parseBuybackPage,
  parseCatalogPage,
  priceKeyOf,
  weightKey,
} from "@/lib/azergold";
import {
  buildGoldHoldings,
  priceGoldHoldings,
  productIdOf,
} from "@/lib/physicalGold";

// Trimmed copies of the live azergold.gift markup (2026-12-01).
const BUYBACK_HTML = `
<h3 style="width: 500px;" class="product-qty">Cari gerialış qiymətləri <span style="margin-left:1rem;color:#000">01.12.2026</span></h3>
<div class="cart-product-img"><img src="/storage/category/thumbnail/1750920962044965.png" alt="Qızıl sikkə"></div>
<table class="table"><thead><tr>
  <th data-label="Məhsulun adı" class="product-name">Məhsulun adı</th>
  <th data-label="Çəki" class="product-weight">Çəki</th>
  <th data-label="Qiymət" class="product-price text-right">Qiymət</th>
</tr></thead><tbody><tr>
  <td class="product-name pt-4" data-label="Məhsulun adı" data-title="Məhsulun adı">Qızıl sikkə
  </td>
  <td class="product-price pt-4" data-label="Çəki" data-title="Çəki">
      <span> 5 qr</span>
  </td>
  <td class="product-price pt-4 text-right" data-label="Qiymət" data-title="Qiymət">
      <span>1015 ₼</span>
  </td>
</tr></tbody></table>
<table class="table"><tbody><tr>
  <td class="product-name pt-4" data-label="Məhsulun adı" data-title="Məhsulun adı">Qızıl külçə
  </td>
  <td class="product-price pt-4" data-label="Çəki" data-title="Çəki">
      <span> 1 qr</span>
  </td>
  <td class="product-price pt-4 text-right" data-label="Qiymət" data-title="Qiymət">
      <span>203 ₼</span>
  </td>
</tr></tbody></table>
<table class="table"><tbody><tr>
  <td class="product-name pt-4" data-label="Məhsulun adı" data-title="Məhsulun adı">Qızıl külçə</td>
  <td class="product-price pt-4" data-label="Çəki" data-title="Çəki"><span> 1 oz</span></td>
  <td class="product-price pt-4 text-right" data-label="Qiymət" data-title="Qiymət"><span>6313.99 ₼</span></td>
</tr></tbody></table>`;

const CATALOG_HTML = `
<div class="col-12 col-md-6 col-lg-4 mb-3 pro-filter"
    data-category="qizil-sikke
   5-qr">
    <div class="product-box">
        <div class="product-img">
            <a href="https://azergold.gift/mehsul/50">
                <img src="/storage/product/thumbnail/1845216173192564.png"
                    alt="LAÇIN" style="width: 120px;height:120px">
            </a>
        </div>
        <div class="product-content text-center">
            <div class="product-price"><span>₼
                    1,130.00</span></div>
            <a href="https://azergold.gift/mehsul/50">
                <p class="product-name pro-cont">LAÇIN</p>
            </a>
            <span
                class="product-weight pro-cont">Qızıl sikkə
                •
                5 qr</span>
        </div>
    </div>
</div>
<div class="col-12 col-md-6 col-lg-4 mb-3 pro-filter"
    data-category="qizil-kulce
   1-qr">
    <div class="product-box">
        <div class="product-img">
            <a href="https://azergold.gift/mehsul/65">
                <img src="/storage/product/thumbnail/1864629181350121.png"
                    alt="QIZIL KÜLÇƏ" style="width: 120px;height:120px">
            </a>
        </div>
        <div class="product-content text-center">
            <div class="product-price"><span>₼
                    220.00</span></div>
            <a href="https://azergold.gift/mehsul/65">
                <p class="product-name pro-cont">QIZIL KÜLÇƏ</p>
            </a>
            <span
                class="product-weight pro-cont">Qızıl külçə
                •
                1 qr</span>
        </div>
    </div>
</div>`;

describe("parseAznPrice", () => {
  it("reads both pages' formats", () => {
    expect(parseAznPrice("203 ₼")).toBe(203);
    expect(parseAznPrice("2029.99 ₼")).toBe(2029.99);
    expect(parseAznPrice("₼\n 4,415.00")).toBe(4415);
    expect(parseAznPrice("₼ 198,750.00")).toBe(198750);
  });
  it("accepts a decimal comma and Azerbaijani grouping", () => {
    expect(parseAznPrice("211,50 ₼")).toBe(211.5);
    expect(parseAznPrice("1.015,50 ₼")).toBe(1015.5);
  });
  it("rejects text without a positive number", () => {
    expect(parseAznPrice("—")).toBeNull();
    expect(parseAznPrice("0 ₼")).toBeNull();
  });
});

describe("price keys", () => {
  it("joins the catalog and buyback spellings of one product", () => {
    expect(weightKey(" 1 qr")).toBe("1qr");
    expect(weightKey("1-qr")).toBe("1qr");
    expect(weightKey("2,5 qr")).toBe("2.5qr");
    expect(weightKey("10 oz")).toBe("10oz");
    expect(priceKeyOf("Qızıl külçə", "1 qr")).toBe("qizil-kulce|1qr");
    expect(priceKeyOf("QIZIL KÜLÇƏ", "1-qr")).toBe("qizil-kulce|1qr");
  });
});

describe("parseBuybackPage", () => {
  it("reads every row and the table date", () => {
    const { dateIso, buyback } = parseBuybackPage(BUYBACK_HTML);
    expect(dateIso).toBe("2026-12-01");
    expect(buyback).toEqual({
      "qizil-sikke|5qr": 1015,
      "qizil-kulce|1qr": 203,
      "qizil-kulce|1oz": 6313.99,
    });
  });
});

describe("parseCatalogPage", () => {
  it("reads each card without borrowing from its neighbour", () => {
    const products = parseCatalogPage(CATALOG_HTML);
    expect(Object.keys(products).sort()).toEqual(["50", "65"]);
    expect(products["65"]).toEqual({
      id: "65",
      name: "QIZIL KÜLÇƏ",
      kindLabel: "Qızıl külçə",
      weightLabel: "1 qr",
      priceKey: "qizil-kulce|1qr",
      salePriceAzn: 220,
      imageUrl:
        "https://azergold.gift/storage/product/thumbnail/1864629181350121.png",
      url: "https://azergold.gift/mehsul/65",
    });
    expect(products["50"].salePriceAzn).toBe(1130);
    expect(products["50"].priceKey).toBe("qizil-sikke|5qr");
  });
});

describe("ourOfferAzn", () => {
  it("sits halfway between AzerGold's sale and buyback, to the qəpik", () => {
    expect(ourOfferAzn(220, 203)).toBe(211.5);
    expect(ourOfferAzn(1130, 1015)).toBe(1072.5);
    expect(ourOfferAzn(6510, 6313.99)).toBe(6412);
    expect(ourOfferAzn(435, 406.01)).toBe(420.51);
  });
  it("has no offer when either price is unknown", () => {
    expect(ourOfferAzn(null, 203)).toBeNull();
    expect(ourOfferAzn(220, null)).toBeNull();
  });
});

describe("physical gold holdings", () => {
  const rows = [
    { holderName: "Ana Adı", date: "2026-12-01", productRef: "https://azergold.gift/mehsul/65", count: 1 },
    { holderName: "ana  adı", date: "2026-12-05", productRef: "65", count: 1 },
    { holderName: "Ana Adı", date: "2026-12-06", productRef: "mehsul/50", count: 1 },
    { holderName: "Ana Adı", date: "2026-12-07", productRef: "mehsul/50", count: -1 },
    { holderName: "Ana Adı", date: "2026-12-07", productRef: "külçə", count: 1 },
    { holderName: "Başqası", date: "2026-12-01", productRef: "65", count: 3 },
  ];

  it("accepts a product link or a bare id", () => {
    expect(productIdOf("https://azergold.gift/mehsul/65")).toBe("65");
    expect(productIdOf(" 65 ")).toBe("65");
    expect(productIdOf("Qızıl külçə")).toBeNull();
  });

  it("nets one holder's pieces per product and drops sold-out ones", () => {
    expect(buildGoldHoldings("Ana Adı", rows)).toEqual([
      { productId: "65", count: 2 },
    ]);
  });

  it("prices each piece three ways", () => {
    const prices = {
      buybackDateIso: "2026-12-01",
      buyback: parseBuybackPage(BUYBACK_HTML).buyback,
      products: parseCatalogPage(CATALOG_HTML),
    };
    const [line] = priceGoldHoldings(buildGoldHoldings("Ana Adı", rows), prices);
    expect(line).toMatchObject({
      title: "Qızıl külçə",
      weightLabel: "1 qr",
      kindNote: null,
      image: "/images/gold/azergold-kulce-1qr.webp",
      salePriceAzn: 220,
      buybackAzn: 203,
      ourOfferAzn: 211.5,
      count: 2,
    });
  });

  it("keeps the picture and name when AzerGold can't be read", () => {
    const [line] = priceGoldHoldings(buildGoldHoldings("Ana Adı", rows), null);
    expect(line).toMatchObject({
      title: "Qızıl külçə",
      weightLabel: "1 qr",
      kindNote: null,
      image: "/images/gold/azergold-kulce-1qr.webp",
      ourOfferAzn: null,
    });
  });

  it("titles a coin by its design", () => {
    const prices = {
      buybackDateIso: null,
      buyback: parseBuybackPage(BUYBACK_HTML).buyback,
      products: parseCatalogPage(CATALOG_HTML),
    };
    const [coin] = priceGoldHoldings(
      [{ productId: "50", count: 1 }],
      prices,
    );
    expect(coin).toMatchObject({
      title: "Laçın",
      weightLabel: "5 qr",
      kindNote: "Qızıl sikkə",
      buybackAzn: 1015,
      ourOfferAzn: 1072.5,
    });
  });
});
