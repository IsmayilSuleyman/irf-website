import { sheets as sheetsApi } from "@googleapis/sheets";
import { getSheetsReadAuth } from "@/lib/googleAuth";
import { unstable_cache } from "next/cache";
import { USD_TO_AZN } from "@/lib/portfolio";
import { parseSheetDateMs } from "@/lib/sheetDates";
import {
  BOND_SECTOR,
  fundBondBook,
  isBondRowSymbol,
  parseFundBondRows,
  type FundBondLot,
} from "@/lib/fundBonds";
import {
  DEPOSIT_SECTOR,
  DEPOSIT_SYMBOL,
  fundDepositBook,
  parseFundDepositRows,
  type FundDeposit,
  type FundDepositBook,
} from "@/lib/fundDeposits";
import type { NavPoint } from "@/lib/priceHistory";

export type Holder = {
  name: string;
  units: number;
  percent: number; // 0..1
  valueAzn: number;
};

export type FundData = {
  /** Everything the fund owns: the Watchlist total plus its deposits. */
  totalCapital: number;
  debtCapital: number;
  netCapital: number;
  totalUnits: number;
  unitPrice: number;
  holders: Holder[];
};

export type Transaction = {
  holderName: string;
  date: string;
  units: number;
  price: number;
};

export type HolderPerformance = {
  totalUnits: number;
  totalInvested: number;
  avgBuyPrice: number | null;
  currentValue: number;
  pnlAzn: number;
  pnlPct: number;
};

export type Holding = {
  symbol: string;
  name: string;
  priceUsd: number;
  avgPurchaseUsd: number | null;
  sharesHeld: number;
  costBasisAzn: number;
  valueAzn: number;
  percent: number; // 0..1 of portfolio total
  isCash: boolean;
  changePct: number | null; // null for Cash or when avg missing
  dayChangePct: number | null; // daily % change from Watchlist col G; null for Cash
  // Dollar-denominated companions to the percent changes, derived from shares
  // (col H) and daily price change (col F). Null when the underlying cells
  // are missing or zero.
  dayChangeUsd: number | null;
  totalPnlUsd: number | null;
  sector: string | null; // from Watchlist col K; Cash rows are bucketed as "Cash"
  // Momentum reference prices from Watchlist cols R..U (all genuinely USD):
  // closes ~4W / ~13W ago, the first close of the current year, and the
  // ~200-day average close. Null when the cell is blank (no history, Cash).
  ref4wUsd: number | null;
  ref13wUsd: number | null;
  refYtdUsd: number | null;
  avg200Usd: number | null;
  /** The bonds behind the "İSTİQRAZLAR" row; absent on every other row. */
  bonds?: FundBondLot[];
  /** The deposits behind the "Depozitlər" row; absent on every other row. */
  deposits?: FundDepositBook;
};

// Official CBAR peg — canonical definition moved to the client-safe money
// module (lib/portfolio); re-exported so existing server-side imports keep
// working.
export { USD_TO_AZN };

// One auth client per instance (token reuse) — see lib/googleAuth.
const getAuth = getSheetsReadAuth;

const parseAzn = (v: unknown): number => {
  if (v == null) return 0;
  const cleaned = String(v).replace(/[₼\s,]/g, "");
  const n = Number(cleaned.replace(/[^\d.\-]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

// One Google Sheets API call covers every range the app needs. This keeps
// quota usage to a single read per cache miss instead of one per tab, which
// lets the dashboard auto-refresh on a tight cadence without brushing the
// 60-reads/minute/user limit.
type SheetSnapshot = {
  irf: string[][];
  sahiblik: string[][];
  transactions: string[][];
  watchlist: string[][];
  debts: string[][];
};

const EMPTY_SNAPSHOT: SheetSnapshot = {
  irf: [],
  sahiblik: [],
  transactions: [],
  watchlist: [],
  debts: [],
};

const SHEET_RANGES = [
  "'IRF'!A1:D20",
  "'Sahiblik'!A1:C20",
  "'Transactions'!A1:D1000",
  "'Watchlist'!B9:U50",
  "'Debts'!A2:E50",
] as const;

async function fetchSheetSnapshot(): Promise<SheetSnapshot> {
  const sheetId = process.env.SHEET_ID;
  if (!sheetId) throw new Error("SHEET_ID env var is missing");
  const sheets = sheetsApi({ version: "v4", auth: getAuth() });
  // One quick retry rides over most transient failures (429s, network
  // blips). The final failure THROWS instead of returning an empty
  // snapshot: unstable_cache used to store that empty result for a full
  // minute, and an empty holders list reads as "Sahiblik tapılmadı" on
  // every dashboard — a Google API hiccup masquerading as an unlinked
  // account. Errors are never cached, so the next request tries fresh.
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 400));
    try {
      const res = await sheets.spreadsheets.values.batchGet({
        spreadsheetId: sheetId,
        ranges: SHEET_RANGES as unknown as string[],
      });
      const vr = res.data.valueRanges ?? [];
      return {
        irf: (vr[0]?.values ?? []) as string[][],
        sahiblik: (vr[1]?.values ?? []) as string[][],
        transactions: (vr[2]?.values ?? []) as string[][],
        watchlist: (vr[3]?.values ?? []) as string[][],
        debts: (vr[4]?.values ?? []) as string[][],
      };
    } catch (err) {
      lastErr = err;
      console.error(`Sheets batchGet failed (attempt ${attempt + 1}):`, err);
    }
  }
  throw lastErr;
}

const getCachedSheetSnapshot = unstable_cache(
  async (): Promise<SheetSnapshot> => fetchSheetSnapshot(),
  ["irf-sheet-snapshot"],
  { revalidate: 60, tags: ["sheet"] },
);

// Last snapshot that actually came back with data, kept per server
// instance. When the cache is cold AND the live fetch (with its retry)
// still fails, slightly stale figures beat an empty fund; only a fresh
// instance with no history ever degrades to the empty snapshot — and the
// dashboard renders that case as "temporarily unavailable, retrying",
// never as an unlinked account.
let lastGoodSnapshot: SheetSnapshot | null = null;

async function getSheetSnapshot(): Promise<SheetSnapshot> {
  try {
    const snap = await getCachedSheetSnapshot();
    lastGoodSnapshot = snap;
    return snap;
  } catch (err) {
    console.error("Sheets snapshot unavailable, serving fallback:", err);
    return lastGoodSnapshot ?? EMPTY_SNAPSHOT;
  }
}

function findRowByPrefix(rows: string[][], prefix: string): number {
  return rows.findIndex((r) =>
    r[0]?.toString().trim().toLowerCase().startsWith(prefix.toLowerCase()),
  );
}

/** The IRF tab's own "Depozitlər" row (label in col B, value in col D). The
 *  sheet adds it to the net capital, on top of the Watchlist total. */
function parseDepositsAzn(irfRows: string[][]): number {
  const row = irfRows.find((r) => /^depozit/i.test(String(r?.[1] ?? "").trim()));
  return Math.max(0, parseAzn(row?.[3]));
}

export function parseFundData(irfRows: string[][], sahiblikRows: string[][]): FundData {
  // Fund totals come from the IRF tab — labels in col A, values in col D (index 3)
  const cellAt = (label: string) => {
    const idx = findRowByPrefix(irfRows, label);
    return idx >= 0 ? irfRows[idx]?.[3] : undefined;
  };

  const totalCapital =
    parseAzn(cellAt("Ümumi Kapital")) + parseDepositsAzn(irfRows);
  const debtCapital = parseAzn(cellAt("Borclu Kapital"));
  const netCapital = parseAzn(cellAt("Xalis Kapital"));
  const totalUnits = parseAzn(cellAt("Pay sayı"));
  const unitPrice = parseAzn(cellAt("1 payın qiyməti"));

  // Holders come from the Sahiblik tab — col A: name, col B: value, col C: units
  const holders: Holder[] = [];
  for (let i = 1; i < sahiblikRows.length; i++) { // skip header row
    const name = sahiblikRows[i]?.[0]?.toString().trim();
    if (!name) break;
    const valueAzn = parseAzn(sahiblikRows[i]?.[1]);
    const units = parseAzn(sahiblikRows[i]?.[2]);
    const percent = totalUnits > 0 ? units / totalUnits : 0;
    holders.push({ name, units, percent, valueAzn });
  }

  return { totalCapital, debtCapital, netCapital, totalUnits, unitPrice, holders };
}

export async function getFundData(): Promise<FundData> {
  const snap = await getSheetSnapshot();
  return parseFundData(snap.irf, snap.sahiblik);
}

function parseTransactions(rows: string[][]): Transaction[] {
  const out: Transaction[] = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;
    const holderName = row[0]?.toString().trim();
    if (!holderName) continue;
    const date = row[1]?.toString().trim() ?? "";
    const units = parseAzn(row[2]);
    const price = parseAzn(row[3]);
    if (!Number.isFinite(units) || units === 0) continue;
    out.push({ holderName, date, units, price });
  }
  return out;
}

export async function getTransactions(): Promise<Transaction[]> {
  const snap = await getSheetSnapshot();
  return parseTransactions(snap.transactions);
}

function parseHoldings(rows: string[][]): Holding[] {
  // Watchlist columns (B..K): B=Symbol, D=Stock Name, E=Price USD, I=Value USD,
  // J=Avg Purchase USD, K=Sector. Row 8 is the header; data lives at B9:K50.
  // Some tickers (e.g. IBIT, IREN) have no Google-Finance name in col D — fall
  // back to the ticker symbol so rows are never silently dropped.
  const raw: Holding[] = [];
  for (const row of rows) {
    if (!row) continue;
    const symbol = row[0]?.toString().trim() ?? "";
    const name = row[2]?.toString().trim() ?? "";
    if (!symbol && !name) continue;
    const priceUsd = parseAzn(row[3]);
    const dayPriceDeltaUsd = parseAzn(row[4]); // col F: daily $ price move
    const dayChangeRaw = row[5]?.toString().trim() ?? "";
    const sharesHeld = parseAzn(row[6]); // col H
    const valueUsd = parseAzn(row[7]);
    const avgPurchaseUsd = parseAzn(row[8]);
    const sectorRaw = row[9]?.toString().trim() ?? "";
    // Cols R..U (row[16..19]): momentum reference prices; blank cells (no
    // trading history, Cash row) become null.
    const refPrice = (v: unknown): number | null => {
      const n = parseAzn(v);
      return Number.isFinite(n) && n > 0 ? n : null;
    };
    const ref4wUsd = refPrice(row[16]);
    const ref13wUsd = refPrice(row[17]);
    const refYtdUsd = refPrice(row[18]);
    const avg200Usd = refPrice(row[19]);
    const isCash =
      /^cash$/i.test(symbol) || /cash/i.test(name) || /nağd/i.test(name);
    const valueAzn = valueUsd * USD_TO_AZN;
    if (valueAzn <= 0 && !isCash) continue;
    const changePct =
      isCash || !avgPurchaseUsd
        ? null
        : (priceUsd - avgPurchaseUsd) / avgPurchaseUsd;
    // Col G may be formatted as "2.3%" or a raw number like 2.3 (percent form).
    const hasPercentSign = /%/.test(dayChangeRaw);
    const dayChangeNum = Number(dayChangeRaw.replace(/[^\d.\-]/g, ""));
    const dayChangePct =
      isCash || !dayChangeRaw || !Number.isFinite(dayChangeNum)
        ? null
        : hasPercentSign || Math.abs(dayChangeNum) > 1
          ? dayChangeNum / 100
          : dayChangeNum;
    const sector = isCash ? "Nağd pul" : sectorRaw || null;
    const dayChangeUsd =
      isCash || !sharesHeld || !Number.isFinite(dayPriceDeltaUsd)
        ? null
        : dayPriceDeltaUsd * sharesHeld * USD_TO_AZN;
    const totalPnlUsd =
      isCash || !avgPurchaseUsd || !sharesHeld
        ? null
        : (priceUsd - avgPurchaseUsd) * sharesHeld * USD_TO_AZN;
    const costBasisAzn =
      isCash || !avgPurchaseUsd || !sharesHeld
        ? 0
        : avgPurchaseUsd * sharesHeld * USD_TO_AZN;
    raw.push({
      symbol,
      name: name || symbol,
      priceUsd,
      avgPurchaseUsd: avgPurchaseUsd || null,
      sharesHeld,
      costBasisAzn,
      valueAzn,
      percent: 0,
      isCash,
      changePct,
      dayChangePct,
      dayChangeUsd,
      totalPnlUsd,
      sector,
      ref4wUsd,
      ref13wUsd,
      refYtdUsd,
      avg200Usd,
    });
  }
  const total = raw.reduce((s, h) => s + h.valueAzn, 0);
  const withPct = raw.map((h) => ({
    ...h,
    percent: total > 0 ? h.valueAzn / total : 0,
  }));
  withPct.sort((a, b) => b.valueAzn - a.valueAzn);
  return withPct;
}

export async function getHoldings(): Promise<Holding[]> {
  const snap = await getSheetSnapshot();
  const holdings = parseHoldings(snap.watchlist);
  const depositsAzn = parseDepositsAzn(snap.irf);
  // Each tab is read only once the sheet's total carries its money.
  const [bonds, deposits] = await Promise.all([
    holdings.some((h) => isBondRowSymbol(h.symbol))
      ? bondTab.rows().then((r) => parseFundBondRows(r, sheetTodayIso()))
      : null,
    depositsAzn > 0
      ? depositTab.rows().then((r) => parseFundDepositRows(r, sheetTodayIso()))
      : null,
  ]);
  const skipped = [...(bonds?.skipped ?? []), ...(deposits?.skipped ?? [])];
  if (skipped.length > 0) {
    console.error("Bond or deposit rows that could not be read:", skipped);
  }
  return withFundDeposits(
    bonds ? withFundBonds(holdings, bonds.lots) : holdings,
    depositsAzn,
    deposits?.lots ?? [],
  );
}

/**
 * Adds the deposits as one holding. Its value is the IRF tab's own figure —
 * the one inside the unit price; the Depozitlər tab adds the details.
 */
export function withFundDeposits(
  holdings: Holding[],
  depositsAzn: number,
  lots: FundDeposit[],
): Holding[] {
  if (!(depositsAzn > 0)) return holdings;
  const book = lots.length > 0 ? fundDepositBook(lots) : undefined;
  const cost = book?.countedAzn ?? depositsAzn;
  const row: Holding = {
    symbol: DEPOSIT_SYMBOL,
    name: "Depozitlər",
    sector: DEPOSIT_SECTOR,
    priceUsd: depositsAzn / USD_TO_AZN,
    avgPurchaseUsd: null,
    sharesHeld: 1,
    costBasisAzn: cost,
    valueAzn: depositsAzn,
    percent: 0,
    isCash: false,
    // Interest-free money has no result to show, not a result of 0,0%.
    changePct: book && book.pnlAzn > 0 && cost > 0 ? book.pnlAzn / cost : null,
    totalPnlUsd: book && book.pnlAzn > 0 ? book.pnlAzn : null,
    dayChangeUsd: book && book.dailyAzn > 0 ? book.dailyAzn : null,
    dayChangePct:
      book && book.dailyAzn > 0 ? book.dailyAzn / depositsAzn : null,
    ref4wUsd: null,
    ref13wUsd: null,
    refYtdUsd: null,
    avg200Usd: null,
    deposits: book,
  };
  const all = [...holdings, row].sort((a, b) => b.valueAzn - a.valueAzn);
  const total = all.reduce((s, h) => s + h.valueAzn, 0);
  return all.map((h) => ({ ...h, percent: h.valueAzn / total }));
}

/**
 * Puts the bonds behind the Watchlist's bond row. The row's VALUE stays the
 * sheet's — it is what the unit price was computed from; the tab adds the
 * cost, the result and the daily interest that one line cannot express.
 */
export function withFundBonds(
  holdings: Holding[],
  lots: FundBondLot[],
): Holding[] {
  const book = lots.length > 0 ? fundBondBook(lots) : null;
  return holdings.map((h) => {
    if (!isBondRowSymbol(h.symbol)) return h;
    const row = { ...h, sector: h.sector ?? BOND_SECTOR };
    if (!book) return row;
    return {
      ...row,
      bonds: book.lots,
      costBasisAzn: book.costAzn,
      changePct: book.changePct,
      totalPnlUsd: book.pnlAzn, // AZN, like every row's (see the type)
      dayChangeUsd: book.dailyAzn,
      dayChangePct: book.valueAzn > 0 ? book.dailyAzn / book.valueAzn : null,
    };
  });
}

// The spreadsheet runs on New York time, so its TODAY() turns over in the
// Baku morning. The bonds follow the same clock: the listed values then
// always add up to the row the sheet computed.
function sheetTodayIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

// The tabs behind the bond and deposit rows. Isolated like Aktivlər: a tab
// that doesn't exist reads as empty, transient failures are never cached.
// Raw values, so 99,34% arrives as 0.9934 whatever the cell's format.
function detailTab(range: string, cacheKey: string) {
  const cached = unstable_cache(
    async (): Promise<unknown[][]> => {
      const sheetId = process.env.SHEET_ID;
      if (!sheetId) return [];
      try {
        const sheets = sheetsApi({ version: "v4", auth: getAuth() });
        const res = await sheets.spreadsheets.values.get({
          spreadsheetId: sheetId,
          range,
          valueRenderOption: "UNFORMATTED_VALUE",
          dateTimeRenderOption: "FORMATTED_STRING",
        });
        return (res.data.values ?? []) as unknown[][];
      } catch (err) {
        const code = (err as { code?: number | string })?.code;
        if (code === 400 || code === 404 || code === "400" || code === "404") {
          return [];
        }
        throw err;
      }
    },
    [cacheKey],
    { revalidate: 60, tags: ["sheet"] },
  );
  let lastGood: unknown[][] | null = null;
  return {
    async rows(): Promise<unknown[][]> {
      try {
        lastGood = await cached();
        return lastGood;
      } catch (err) {
        console.error(`${range} fetch failed, serving fallback:`, err);
        return lastGood ?? [];
      }
    },
  };
}

const bondTab = detailTab("'İstiqrazlar'!A2:M60", "irf-fund-bonds");
const depositTab = detailTab("'Depozitlər'!A2:G40", "irf-fund-deposits");

export type AssetTransaction = {
  holderName: string;
  date: string;
  /** Uppercased ETF ticker, e.g. SPY / IBIT / GLDM / SIVR. */
  symbol: string;
  /** Fractional allowed; negative = sale (Transactions-tab convention). */
  units: number;
  /** Actual USD fill price per unit (market price at the deal). */
  priceUsd: number;
  /**
   * Col G: what the holder actually paid, AZN. null (blank cell) means
   * "paid the market fill" — units × price × peg; an explicit 0 is a gift,
   * whose whole value then counts as gain. Ignored on sale rows.
   */
  paidAzn: number | null;
};

// Personal ETF ledger (the Aktivlər tab): İsmayıl records verbally-agreed
// buys/sells here, one row per deal. Fetched OUTSIDE the batchGet on
// purpose — batchGet fails wholesale on an unknown range, so a
// not-yet-created tab must not take the whole dashboard's sheet data down
// with it. A genuinely missing tab (deterministic 400/404) still reads as
// an empty ledger and is cacheable; TRANSIENT failures throw so they are
// never cached as "no positions" — the wrapper below serves the last good
// rows instead.
const getCachedAssetSheetRows = unstable_cache(
  async (): Promise<string[][]> => {
    const sheetId = process.env.SHEET_ID;
    if (!sheetId) return [];
    try {
      const sheets = sheetsApi({ version: "v4", auth: getAuth() });
      const res = await sheets.spreadsheets.values.get({
        spreadsheetId: sheetId,
        range: "'Aktivlər'!A2:G200",
      });
      return (res.data.values ?? []) as string[][];
    } catch (err) {
      const code = (err as { code?: number | string })?.code;
      if (code === 400 || code === 404 || code === "400" || code === "404") {
        console.error("Aktivlər tab missing (cacheable empty):", err);
        return [];
      }
      throw err;
    }
  },
  ["irf-asset-transactions"],
  { revalidate: 60, tags: ["sheet"] },
);

let lastGoodAssetRows: string[][] | null = null;

async function getAssetSheetRows(): Promise<string[][]> {
  try {
    const rows = await getCachedAssetSheetRows();
    lastGoodAssetRows = rows;
    return rows;
  } catch (err) {
    console.error("Aktivlər sheet fetch failed, serving fallback:", err);
    return lastGoodAssetRows ?? [];
  }
}

export async function getAssetTransactions(): Promise<AssetTransaction[]> {
  const rows = await getAssetSheetRows();
  const out: AssetTransaction[] = [];
  for (const row of rows) {
    if (!row) continue;
    const holderName = row[0]?.toString().trim();
    const symbol = row[2]?.toString().trim().toUpperCase();
    if (!holderName || !symbol) continue;
    const date = row[1]?.toString().trim() ?? "";
    const units = parseAzn(row[3]);
    const priceUsd = parseAzn(row[4]);
    if (!Number.isFinite(units) || units === 0) continue;
    // Blank G ≠ "0" — a blank falls back to the market fill, an explicit 0
    // records a gift.
    const paidRaw = row[6]?.toString().trim();
    const paidAzn = paidRaw ? parseAzn(paidRaw) : null;
    out.push({ holderName, date, symbol, units, priceUsd, paidAzn });
  }
  return out;
}

/** One row of the Qızıl tab — physical AzerGold pieces a holder owns. */
export type GoldHoldingRow = {
  holderName: string;
  /** As typed (ISO expected); shown back as the purchase date. */
  date: string;
  /** Col C: the AzerGold product link (azergold.gift/mehsul/65) or its id. */
  productRef: string;
  /** Col D: pieces; blank = 1, negative = sold back. */
  count: number;
};

// Physical-gold ledger (the Qızıl tab): A holder, B date, C AzerGold product,
// D count. Same isolation as Aktivlər — its own read, so a tab that doesn't
// exist yet reads as an empty ledger instead of breaking the batch, and
// transient failures fall back to the last good rows instead of caching
// "owns nothing".
const getCachedGoldSheetRows = unstable_cache(
  async (): Promise<string[][]> => {
    const sheetId = process.env.SHEET_ID;
    if (!sheetId) return [];
    try {
      const sheets = sheetsApi({ version: "v4", auth: getAuth() });
      const res = await sheets.spreadsheets.values.get({
        spreadsheetId: sheetId,
        range: "'Qızıl'!A2:D200",
      });
      return (res.data.values ?? []) as string[][];
    } catch (err) {
      const code = (err as { code?: number | string })?.code;
      if (code === 400 || code === 404 || code === "400" || code === "404") {
        return [];
      }
      throw err;
    }
  },
  ["irf-gold-holdings"],
  { revalidate: 60, tags: ["sheet"] },
);

let lastGoodGoldRows: string[][] | null = null;

export async function getGoldHoldingRows(): Promise<GoldHoldingRow[]> {
  let rows: string[][];
  try {
    rows = await getCachedGoldSheetRows();
    lastGoodGoldRows = rows;
  } catch (err) {
    console.error("Qızıl sheet fetch failed, serving fallback:", err);
    rows = lastGoodGoldRows ?? [];
  }
  const out: GoldHoldingRow[] = [];
  for (const row of rows) {
    if (!row) continue;
    const holderName = row[0]?.toString().trim();
    const productRef = row[2]?.toString().trim();
    if (!holderName || !productRef) continue;
    const countRaw = row[3]?.toString().trim();
    const count = countRaw ? parseAzn(countRaw) : 1;
    if (!Number.isFinite(count) || count === 0) continue;
    out.push({
      holderName,
      date: row[1]?.toString().trim() ?? "",
      productRef,
      count,
    });
  }
  return out;
}

export type Debt = {
  name: string;
  originalAzn: number;
  remainingAzn: number;
  monthlyPaymentAzn: number;
  annualInterestRate: number; // 0..1, e.g. 0.12 for 12%
};

function parseDebts(rows: string[][]): Debt[] {
  const out: Debt[] = [];
  for (const row of rows) {
    const name = row[0]?.toString().trim();
    if (!name) continue;
    const originalAzn = parseAzn(row[1]);
    const remainingAzn = parseAzn(row[2]);
    const monthlyPaymentAzn = parseAzn(row[3]);
    const annualInterestRate = parseAzn(row[4]) / 100;
    out.push({ name, originalAzn, remainingAzn, monthlyPaymentAzn, annualInterestRate });
  }
  return out;
}

export async function getDebts(): Promise<Debt[]> {
  const snap = await getSheetSnapshot();
  return parseDebts(snap.debts);
}

const norm = (s: string) =>
  s.trim().toLocaleLowerCase("az-AZ").replace(/\s+/g, " ");

export async function getHolderByName(
  name: string | undefined | null,
): Promise<Holder | undefined> {
  if (!name) return undefined;
  const data = await getFundData();
  const target = norm(name);
  return data.holders.find((h) => norm(h.name) === target);
}

export function computeHolderPerformance(
  holderName: string,
  transactions: Transaction[],
  currentPrice: number,
  currentUnits: number,
): HolderPerformance {
  const target = norm(holderName);
  const mine = transactions.filter((t) => norm(t.holderName) === target);

  let buyUnits = 0;
  let totalInvested = 0;
  for (const t of mine) {
    if (t.units > 0) {
      buyUnits += t.units;
      totalInvested += t.units * t.price;
    }
  }

  const avgBuyPrice = buyUnits > 0 ? totalInvested / buyUnits : null;
  const currentValue = currentUnits * currentPrice;
  // Cost basis attributable to currently-held units (assumes FIFO/avg-cost)
  const costBasisOfHeld = avgBuyPrice != null ? avgBuyPrice * currentUnits : 0;
  const pnlAzn = avgBuyPrice != null ? currentValue - costBasisOfHeld : 0;
  const pnlPct = costBasisOfHeld > 0 ? pnlAzn / costBasisOfHeld : 0;

  return {
    totalUnits: currentUnits,
    totalInvested,
    avgBuyPrice,
    currentValue,
    pnlAzn,
    pnlPct,
  };
}

/**
 * Builds a per-user holding-value time series by combining price history with
 * the user's transaction history.
 *
 * At each price-history point T:
 *   value_T = Σ(units from transactions on or before T) × unit_price_T
 *
 * Points before the user's first transaction are excluded so the chart starts
 * from when they first held units. Zero-unit stretches AFTER that still emit
 * points (value 0): the dashboard rides the ETF overlay on this grid, so a
 * holder who exited İRF but holds ETFs keeps a chart — it trims zero-value
 * edges after merging the overlay.
 */
export function computeHolderValueHistory(
  holderName: string,
  transactions: Transaction[],
  priceHistory: NavPoint[],
): { label: string; value: number; invested: number; date: string }[] {
  const target = norm(holderName);
  const mine = transactions.filter((t) => norm(t.holderName) === target);

  if (mine.length === 0) return [];

  // Sheet dates parse through parseSheetDateMs (day-first "14.05.2026"
  // included). A row whose date can't be read anchors at the newest price
  // point — no fabricated history, but "now" still owns the units.
  const lastPointMs = Math.max(
    ...priceHistory
      .map((p) => new Date(p.recordedAt).getTime())
      .filter((n) => Number.isFinite(n)),
    0,
  );
  // Date order matters: the average-cost fold below releases basis at the
  // running average, so sells must see the buys that preceded them.
  const mineMs = mine
    .map((t) => ({
      t,
      ms: parseSheetDateMs(t.date) ?? lastPointMs,
    }))
    .sort((a, b) => a.ms - b.ms);

  // Earliest transaction date (ms) — chart starts here
  const firstTxMs = Math.min(...mineMs.map((r) => r.ms));

  const result: {
    label: string;
    value: number;
    invested: number;
    date: string;
  }[] = [];

  for (const point of priceHistory) {
    const pointMs = new Date(point.recordedAt).getTime();
    if (!Number.isFinite(pointMs) || pointMs < firstTxMs) continue;

    // Units held and the cost basis of THOSE UNITS at this point in time —
    // average-cost accounting, the same fold the asset ledger uses: buys add
    // cost, sells release it at the running average. A full exit takes the
    // basis to zero; realized results live in the sale markers and the
    // period pill, not in this line.
    let units = 0;
    let invested = 0;
    for (const { t, ms } of mineMs) {
      if (ms > pointMs) continue;
      if (t.units >= 0) {
        units += t.units;
        invested += t.units * t.price;
      } else {
        const sellUnits = Math.min(-t.units, units);
        if (units > 0) invested -= (invested / units) * sellUnits;
        units -= sellUnits;
      }
    }

    result.push({
      label: point.label,
      value: units > 1e-9 ? units * point.price : 0,
      // The fold keeps the basis non-negative by construction; the clamp
      // only guards float dust.
      invested: Math.max(0, invested),
      date: point.recordedAt,
    });
  }

  return result;
}

/**
 * Whole-fund value time series — the fund-wide analog of
 * computeHolderValueHistory. At each price-history point T:
 *   value_T = Σ(units from ALL transactions on or before T) × unit_price_T
 *
 * Secondary-market trades between holders net to zero units (one side +units,
 * the other −units), so summing every transaction yields the fund's total
 * outstanding units at T. Points before the very first transaction are skipped.
 */
export function computeFundValueHistory(
  transactions: Transaction[],
  priceHistory: NavPoint[],
): { label: string; value: number; date: string }[] {
  if (transactions.length === 0) return [];

  // Same date discipline as computeHolderValueHistory: robust parse,
  // unreadable dates anchored at the newest price point.
  const lastPointMs = Math.max(
    ...priceHistory
      .map((p) => new Date(p.recordedAt).getTime())
      .filter((n) => Number.isFinite(n)),
    0,
  );
  const txMs = transactions.map((t) => ({
    t,
    ms: parseSheetDateMs(t.date) ?? lastPointMs,
  }));
  const firstTxMs = Math.min(...txMs.map((r) => r.ms));

  const result: { label: string; value: number; date: string }[] = [];

  for (const point of priceHistory) {
    const pointMs = new Date(point.recordedAt).getTime();
    if (!Number.isFinite(pointMs) || pointMs < firstTxMs) continue;

    // Total fund units outstanding at this point in time
    let units = 0;
    for (const { t, ms } of txMs) {
      if (ms <= pointMs) {
        units += t.units;
      }
    }

    if (units > 0) {
      result.push({
        label: point.label,
        value: units * point.price,
        date: point.recordedAt,
      });
    }
  }

  return result;
}

/**
 * Transaction-aware holding-value change over a period.
 *
 * Computes how much the user's holding actually gained or lost over the
 * window, netting out cash flows so that fresh buys don't masquerade as gains
 * and sells don't masquerade as losses.
 *
 *   delta = (currentValue + cashOutFromSells) − (pastValue + cashInFromBuys)
 *
 * Where:
 *   currentValue = currentUnits × currentPrice
 *   pastValue    = unitsAtPastDate × pastPrice
 *   unitsAtPastDate = currentUnits − Σ(t.units) over transactions in (pastDate, now]
 *
 * Returns null if no past price is available.
 */
export function computeHoldingDeltaSince(
  holderName: string,
  transactions: Transaction[],
  currentUnits: number,
  currentPrice: number,
  pastPrice: number | null,
  pastDate: Date,
): number | null {
  if (pastPrice == null) return null;

  const target = norm(holderName);
  const pastMs = pastDate.getTime();
  const mineInWindow = transactions.filter((t) => {
    if (norm(t.holderName) !== target) return false;
    // Unreadable dates anchor at "now", so the row nets out of the window
    // like a fresh buy instead of counting as pre-existing value.
    const ts = parseSheetDateMs(t.date);
    return ts == null || ts > pastMs;
  });

  let netUnitsInWindow = 0;
  let cashIn = 0; // cash spent on buys in the window
  let cashOut = 0; // cash received from sells in the window
  for (const t of mineInWindow) {
    netUnitsInWindow += t.units;
    if (t.units > 0) cashIn += t.units * t.price;
    else cashOut += -t.units * t.price;
  }

  const unitsAtPastDate = currentUnits - netUnitsInWindow;
  const pastValue = unitsAtPastDate * pastPrice;
  const currentValue = currentUnits * currentPrice;

  return currentValue + cashOut - (pastValue + cashIn);
}
