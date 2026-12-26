// Bonds the FUND holds (government / corporate paper bought outside), not the
// bonds İsmayılBank issues — those live in lib/bonds.ts and on /bonds.
//
// The money enters the fund through ONE Watchlist row (symbol "İSTİQRAZLAR")
// whose value sums the "İstiqrazlar" tab, so the unit price counts bonds like
// any other holding. This module reads that tab's rows and repeats the tab's
// value rule, so the details on screen add up to the row.
//
// An individual bond has no live quote, so its value is worked out:
//   with coupons:  nominal × price + interest since the last coupon
//   no coupon:     the price climbs evenly from its last quote to 100%
// Interest runs from the last coupon RECORDED AS PAID rather than from the
// calendar. The day a coupon falls due nothing jumps; the accrued part drops
// only when the payment is entered, together with the cash it turned into.
//
// The same rule as the tab's value formula (row 2, column N). A row that is
// still being typed stays blank, so it cannot break the fund's total:
//   =IF(COUNT(C2,D2,G2,H2,J2)<5,"",LET(price,IF(K2="",H2,K2),
//     pdate,IF(L2="",G2,L2),upto,MIN(TODAY(),J2),face,C2*D2,IF(N(E2)=0,
//     face*(price+(1-price)*IFERROR(MAX(0,DAYS360(pdate,upto,TRUE))
//       /DAYS360(pdate,J2,TRUE),1)),
//     face*price+IF(M2="",N(I2),0)
//       +face*E2*MAX(0,DAYS360(IF(M2="",G2,M2),upto,TRUE))/360)))
//
// Pure and client-safe. Dates are "YYYY-MM-DD"; day counts are 30/360.

import { parseSheetDateMs } from "@/lib/sheetDates";

/** Sector text of the fund's bonds — drives the icon, the color, the sleeve. */
export const BOND_SECTOR = "İstiqraz";

/** Bond by sector text: individual bonds and bond ETFs alike. No leading
 *  letter in the pattern: /i does not match the dotted "İ". */
export function isBondSector(sector: string | null | undefined): boolean {
  return /stiqraz|bond/i.test(sector ?? "");
}

/** The Watchlist row that stands for the whole "İstiqrazlar" tab. */
export function isBondRowSymbol(symbol: string | null | undefined): boolean {
  return /^[iıİ]st[iıİ]qraz(lar)?$/i.test((symbol ?? "").trim());
}

export type FundBondTerms = {
  units: number;
  nominalAzn: number;
  /** Annual coupon as a fraction: 0.07 = 7%. Zero = no-coupon note. */
  couponRate: number;
  couponEveryMonths: number;
  /** Clean price at purchase, as a fraction of nominal. */
  buyPrice: number;
  buyDate: string;
  /** Interest already earned by the seller that was paid on top of the price
   *  when buying between two coupons; comes back with the first coupon. */
  boughtInterestAzn: number;
  maturityDate: string;
  /** Latest known clean price (fraction of nominal) and its date. */
  price: number;
  priceDate: string;
  /** Last coupon recorded as paid; null until the first one is. */
  lastCouponPaid: string | null;
};

export type FundBondPosition = {
  faceAzn: number;
  /** Everything paid for it, bought interest included. */
  costAzn: number;
  /** Interest earned and not yet paid out. */
  accruedAzn: number;
  /** Coupons already received — they sit in the fund's cash now. */
  receivedAzn: number;
  valueAzn: number;
  /** Interest earned per day; zero once the bond has matured. */
  dailyAzn: number;
  /** Total result so far, coupons already received included. */
  pnlAzn: number;
  changePct: number | null;
  /** The first coupon not recorded yet; `due` once its date has come. */
  nextCoupon: { date: string; amountAzn: number; due: boolean } | null;
  /** Real calendar days, for people — not the 30/360 count interest uses. */
  daysToMaturity: number;
  /** Share of the purchase → maturity span already behind us, 0..1. */
  elapsed: number;
};

type Ymd = [number, number, number];
const parts = (iso: string): Ymd => iso.split("-").map(Number) as Ymd;

/** Days between two dates on the 30/360 calendar; never negative. */
export function days360(from: string, to: string): number {
  const [y1, m1, d1] = parts(from);
  const [y2, m2, d2] = parts(to);
  const a = Math.min(d1, 30);
  const b = Math.min(d2, 30);
  return Math.max(0, (y2 - y1) * 360 + (m2 - m1) * 30 + (b - a));
}

/** Month arithmetic that clamps to the month's last day (31 Jan + 1 → 28 Feb). */
function addMonths(iso: string, months: number): string {
  const [y, m, d] = parts(iso);
  const m0 = m - 1 + months;
  const year = y + Math.floor(m0 / 12);
  const month = ((m0 % 12) + 12) % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${year}-${pad(month + 1)}-${pad(Math.min(d, last))}`;
}

/** Coupon dates after the purchase, soonest first. Counted back from maturity
 *  so a bond bought between two coupons lands on the issuer's schedule. */
function couponDates(b: FundBondTerms): string[] {
  if (!(b.couponRate > 0) || !(b.couponEveryMonths > 0)) return [];
  const out: string[] = [];
  for (let k = 0; k < 600; k++) {
    const date = addMonths(b.maturityDate, -k * b.couponEveryMonths);
    if (date <= b.buyDate) break;
    out.push(date);
  }
  return out.reverse();
}

export function fundBondPosition(
  b: FundBondTerms,
  today: string,
): FundBondPosition {
  const faceAzn = b.units * b.nominalAzn;
  const costAzn = faceAzn * b.buyPrice + b.boughtInterestAzn;
  // Interest stops at maturity even if the sheet row outlives it.
  const matured = today >= b.maturityDate;
  const until = matured ? b.maturityDate : today;

  let valueAzn: number;
  let accruedAzn: number;
  let dailyAzn: number;
  let receivedAzn = 0;
  let nextCoupon: FundBondPosition["nextCoupon"] = null;
  if (b.couponRate > 0) {
    dailyAzn = (faceAzn * b.couponRate) / 360;
    accruedAzn = b.lastCouponPaid
      ? dailyAzn * days360(b.lastCouponPaid, until)
      : b.boughtInterestAzn + dailyAzn * days360(b.buyDate, until);
    valueAzn = faceAzn * b.price + accruedAzn;
    const full = (faceAzn * b.couponRate * b.couponEveryMonths) / 12;
    couponDates(b).forEach((date, i) => {
      // The first one covers only our own days plus the interest we bought.
      const amountAzn =
        i === 0
          ? b.boughtInterestAzn + dailyAzn * days360(b.buyDate, date)
          : full;
      if (b.lastCouponPaid && date <= b.lastCouponPaid) receivedAzn += amountAzn;
      else nextCoupon ??= { date, amountAzn, due: date <= today };
    });
  } else {
    const span = days360(b.priceDate, b.maturityDate);
    const gone = span > 0 ? days360(b.priceDate, until) / span : 1;
    dailyAzn = span > 0 ? (faceAzn * (1 - b.price)) / span : 0;
    valueAzn = faceAzn * (b.price + (1 - b.price) * gone);
    accruedAzn = valueAzn - costAzn;
  }

  const pnlAzn = valueAzn + receivedAzn - costAzn;
  const span = days360(b.buyDate, b.maturityDate);
  return {
    faceAzn,
    costAzn,
    accruedAzn,
    receivedAzn,
    valueAzn,
    dailyAzn: matured ? 0 : dailyAzn,
    pnlAzn,
    changePct: costAzn > 0 ? pnlAzn / costAzn : null,
    nextCoupon,
    daysToMaturity: Math.max(
      0,
      Math.round((Date.parse(b.maturityDate) - Date.parse(today)) / 86_400_000),
    ),
    elapsed: span > 0 ? Math.min(1, days360(b.buyDate, today) / span) : 1,
  };
}

/** One bond the fund holds, ready to draw. */
export type FundBondLot = {
  name: string;
  terms: FundBondTerms;
  position: FundBondPosition;
};

/**
 * Yearly yield locked in at purchase: coupons plus the gain or loss between
 * the price paid and the nominal, held to maturity. This, not the coupon, is
 * what makes bonds with different prices and terms comparable. Quoted on the
 * coupon frequency (the market convention); null when it cannot be solved.
 */
export function purchaseYield(b: FundBondTerms): number | null {
  const perYear = b.couponEveryMonths > 0 ? 12 / b.couponEveryMonths : 1;
  const periods = (days360(b.buyDate, b.maturityDate) / 360) * perYear;
  if (!(periods > 0) || !(b.buyPrice > 0)) return null;
  const coupon = b.couponRate / perYear;
  const count = Math.ceil(periods - 1e-9);
  const first = periods - (count - 1); // part of a period to the first coupon
  const cleanPriceAt = (y: number) => {
    const q = 1 + y / perYear;
    let pv = 1 / q ** periods;
    for (let k = 0; k < count; k++) pv += coupon / q ** (first + k);
    return pv - coupon * (1 - first);
  };
  let lo = -0.5;
  let hi = 2;
  if (cleanPriceAt(lo) < b.buyPrice || cleanPriceAt(hi) > b.buyPrice)
    return null;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (cleanPriceAt(mid) > b.buyPrice) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export type FundBondBook = {
  /** Soonest maturity first. */
  lots: FundBondLot[];
  valueAzn: number;
  costAzn: number;
  accruedAzn: number;
  dailyAzn: number;
  pnlAzn: number;
  changePct: number | null;
  /** Purchase yields averaged by the money put into each bond. */
  avgYield: number | null;
  nextCoupon: {
    date: string;
    amountAzn: number;
    due: boolean;
    names: string[];
  } | null;
  /** Nominal coming back per calendar year, soonest first. */
  maturities: { year: number; amountAzn: number }[];
};

export function fundBondBook(input: FundBondLot[]): FundBondBook {
  const lots = [...input].sort((a, b) =>
    a.terms.maturityDate.localeCompare(b.terms.maturityDate),
  );
  const sum = (f: (l: FundBondLot) => number) =>
    lots.reduce((s, l) => s + f(l), 0);
  const valueAzn = sum((l) => l.position.valueAzn);
  const costAzn = sum((l) => l.position.costAzn);
  const pnlAzn = sum((l) => l.position.pnlAzn);

  let yieldCost = 0;
  let yieldSum = 0;
  const years = new Map<number, number>();
  let nextCoupon: FundBondBook["nextCoupon"] = null;
  for (const l of lots) {
    const y = purchaseYield(l.terms);
    if (y != null) {
      yieldCost += l.position.costAzn;
      yieldSum += y * l.position.costAzn;
    }
    const year = Number(l.terms.maturityDate.slice(0, 4));
    years.set(year, (years.get(year) ?? 0) + l.position.faceAzn);
    const c = l.position.nextCoupon;
    if (!c) continue;
    if (!nextCoupon || c.date < nextCoupon.date)
      nextCoupon = { ...c, names: [l.name] };
    else if (c.date === nextCoupon.date) {
      nextCoupon.amountAzn += c.amountAzn;
      nextCoupon.names.push(l.name);
    }
  }
  return {
    lots,
    valueAzn,
    costAzn,
    accruedAzn: sum((l) => l.position.accruedAzn),
    dailyAzn: sum((l) => l.position.dailyAzn),
    pnlAzn,
    changePct: costAzn > 0 ? pnlAzn / costAzn : null,
    avgYield: yieldCost > 0 ? yieldSum / yieldCost : null,
    nextCoupon,
    maturities: [...years]
      .map(([year, amountAzn]) => ({ year, amountAzn }))
      .sort((a, b) => a.year - b.year),
  };
}

// ---- Reading the "İstiqrazlar" tab ----
// A name · B code · C units · D nominal ₼ · E annual coupon · F coupon every
// N months · G bought on · H buy price · I interest paid at purchase ₼ ·
// J matures on · K latest price · L its date · M last coupon paid · N value
// (the formula above) · O completeness check. N and O are not read here.

// The tab's own formula decides the fund's money, so a cell it cannot read
// (text where a number belongs, 7 instead of 7%) is not repaired here: that
// would show healthy details beside a wrong total. The row is reported.

/** Blank → null; anything but a number → NaN, which fails every check. */
function cellNumber(v: unknown): number | null {
  if (v == null || v === "") return null;
  return typeof v === "number" ? v : NaN;
}

function cellDate(v: unknown): string | null {
  const ms = parseSheetDateMs(v == null ? null : String(v));
  return ms == null ? null : new Date(ms).toISOString().slice(0, 10);
}

/** The tab's rows as bonds. A row with a missing or impossible cell is left
 *  out and named in `skipped`. */
export function parseFundBondRows(
  rows: unknown[][],
  today: string,
): { lots: FundBondLot[]; skipped: string[] } {
  const lots: FundBondLot[] = [];
  const skipped: string[] = [];
  for (const row of rows) {
    const name = String(row?.[0] ?? "").trim();
    if (!name) continue;
    const units = cellNumber(row[2]);
    const nominalAzn = cellNumber(row[3]);
    const couponRate = cellNumber(row[4]) ?? 0;
    const couponEveryMonths = cellNumber(row[5]) ?? 0;
    const buyDate = cellDate(row[6]);
    const buyPrice = cellNumber(row[7]);
    const boughtInterestAzn = cellNumber(row[8]) ?? 0;
    const maturityDate = cellDate(row[9]);
    const price = cellNumber(row[10]) ?? buyPrice;
    // Prices and coupons are shares: 0.9934, 0.07. Bigger numbers were typed
    // without the percent sign.
    const isPrice = (n: number | null): n is number =>
      n != null && n > 0 && n <= 3;
    if (
      units == null ||
      !(units > 0) ||
      nominalAzn == null ||
      !(nominalAzn > 0) ||
      !isPrice(buyPrice) ||
      !isPrice(price) ||
      !(couponRate >= 0 && couponRate <= 0.5) ||
      !(couponRate === 0 || couponEveryMonths >= 1) ||
      !(boughtInterestAzn >= 0) ||
      !buyDate ||
      !maturityDate ||
      maturityDate <= buyDate
    ) {
      skipped.push(name);
      continue;
    }
    const terms: FundBondTerms = {
      units,
      nominalAzn,
      couponRate,
      couponEveryMonths: couponRate > 0 ? Math.round(couponEveryMonths) : 0,
      buyPrice,
      buyDate,
      boughtInterestAzn,
      maturityDate,
      price,
      priceDate: cellDate(row[11]) ?? buyDate,
      lastCouponPaid: cellDate(row[12]),
    };
    lots.push({ name, terms, position: fundBondPosition(terms, today) });
  }
  return { lots, skipped };
}

/** What the holdings list needs to draw the bond row: a lone bond stands
 *  under its own name, several share one row that opens to list them. */
export function fundBondRow(lots: FundBondLot[] | null | undefined): {
  name?: string;
  sharesHeld?: number;
  bond?: { terms: FundBondTerms; position: FundBondPosition };
  bondBook?: FundBondBook;
} {
  if (!lots || lots.length === 0) return {};
  if (lots.length > 1) return { bondBook: fundBondBook(lots) };
  const [{ name, terms, position }] = lots;
  return { name, sharesHeld: terms.units, bond: { terms, position } };
}
