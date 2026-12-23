import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The cron routes must refuse everyone when CRON_SECRET is not set. They
// used to wrap the bearer check in `if (cronSecret)`, so a missing variable
// switched the check off. Tested twice: the guard by itself, and each of
// the three routes end to end with everything behind the guard mocked — an
// unauthorized request must not reach the Sheet, the database or the
// momentum run.

const { irfTab } = vi.hoisted(() => ({
  // The İRF tab as batchGet returns it, with optional extra rows above the
  // unit count and price — the way a new debt line shifts them down.
  irfTab: (extraRows: string[][], price = "₼12.34") => ({
    data: {
      valueRanges: [
        {
          values: [
            ["Xalis Kapital:", "", "", "₼12,340.00"],
            ...extraRows,
            ["Pay sayı:", "", "", "1000"],
            ["1 payın qiyməti:", "", "", price],
          ],
        },
      ],
    },
  }),
}));

const mocks = vi.hoisted(() => ({
  runMomentumWeekSnapshot: vi.fn(async (_opts?: { dryRun?: boolean }) => ({
    ok: true,
    rows: 12,
  })),
  getBankAccounts: vi.fn(async () => []),
  sheetsGet: vi.fn(async (): Promise<unknown> => irfTab([])),
  rpc: vi.fn(async (_fn: string, _args: Record<string, unknown>) => ({
    data: { recorded_at: "2026-12-12" },
    error: null,
  })),
  createClient: vi.fn(),
}));

vi.mock("@/lib/momentumSnapshot", () => ({
  runMomentumWeekSnapshot: mocks.runMomentumWeekSnapshot,
}));
vi.mock("@/lib/bank", () => ({
  getBankAccounts: mocks.getBankAccounts,
  isPaymentPaid: () => false,
  composeDebtReminderMessage: () => null,
}));
vi.mock("@/lib/push", () => ({ sendPushAll: vi.fn() }));
vi.mock("@/lib/backup", () => ({ pushAdminNotice: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));
vi.mock("@googleapis/sheets", () => ({
  sheets: () => ({ spreadsheets: { values: { batchGet: mocks.sheetsGet } } }),
  auth: { GoogleAuth: class {} },
}));

import { isCronAuthorized, rejectUnlessCron } from "@/lib/cronAuth";
import { GET as recordPrice } from "@/app/api/record-price/route";
import { GET as momentumWeek } from "@/app/api/momentum-week/route";
import { GET as paymentReminders } from "@/app/api/payment-reminders/route";

const SECRET = "test-only-cron-secret";
const ENV_KEYS = [
  "CRON_SECRET",
  "PAYMENT_REMINDER_SECRET",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "GOOGLE_SERVICE_ACCOUNT_JSON",
  "SHEET_ID",
] as const;

const saved: Record<string, string | undefined> = {};
let errorLog: ReturnType<typeof vi.spyOn>;

function setEnv(key: (typeof ENV_KEYS)[number], value: string | undefined) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

function request(path: string, authorization?: string): Request {
  return new Request(`https://site.test${path}`, {
    headers: authorization === undefined ? {} : { authorization },
  });
}

beforeEach(() => {
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
  vi.clearAllMocks();
  mocks.createClient.mockImplementation(() => ({ rpc: mocks.rpc }));
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  for (const key of ENV_KEYS) setEnv(key, saved[key]);
  errorLog.mockRestore();
});

function expectNothingRan() {
  expect(mocks.runMomentumWeekSnapshot).not.toHaveBeenCalled();
  expect(mocks.getBankAccounts).not.toHaveBeenCalled();
  expect(mocks.sheetsGet).not.toHaveBeenCalled();
  expect(mocks.createClient).not.toHaveBeenCalled();
  expect(mocks.rpc).not.toHaveBeenCalled();
}

describe("isCronAuthorized", () => {
  it("accepts the exact bearer", () => {
    expect(isCronAuthorized(request("/x", `Bearer ${SECRET}`), SECRET)).toBe(true);
  });

  it.each([
    ["no header", undefined],
    ["another secret", "Bearer something-else"],
    ["the secret without the scheme", SECRET],
    ["a lower-case scheme", `bearer ${SECRET}`],
    ["the secret plus more", `Bearer ${SECRET}x`],
    ["an empty bearer", "Bearer "],
  ])("refuses %s", (_label, header) => {
    expect(isCronAuthorized(request("/x", header), SECRET)).toBe(false);
  });

  // With no secret configured there is nothing a caller could match — in
  // particular not the strings a template literal makes of a missing value.
  it.each([
    ["no header", undefined],
    ["Bearer undefined", "Bearer undefined"],
    ["Bearer null", "Bearer null"],
    ["an empty bearer", "Bearer "],
    ["an empty header", ""],
  ])("refuses %s when no secret is configured", (_label, header) => {
    expect(isCronAuthorized(request("/x", header), undefined)).toBe(false);
    expect(isCronAuthorized(request("/x", header), "")).toBe(false);
  });

  it("reads CRON_SECRET from the environment by default", () => {
    expect(isCronAuthorized(request("/x", `Bearer ${SECRET}`))).toBe(false);
    setEnv("CRON_SECRET", SECRET);
    expect(isCronAuthorized(request("/x", `Bearer ${SECRET}`))).toBe(true);
  });
});

describe("rejectUnlessCron", () => {
  it("answers 401 without saying why, and logs the missing variable", async () => {
    const res = rejectUnlessCron(request("/api/record-price"));
    expect(res?.status).toBe(401);
    expect(await res?.json()).toEqual({ error: "Unauthorized" });
    expect(errorLog).toHaveBeenCalledTimes(1);
    expect(String(errorLog.mock.calls[0][0])).toContain("/api/record-price");
  });

  it("does not log an ordinary wrong bearer, and never logs the secret", async () => {
    setEnv("CRON_SECRET", SECRET);
    const res = rejectUnlessCron(request("/api/record-price", "Bearer guess"));
    expect(res?.status).toBe(401);
    expect(await res?.json()).toEqual({ error: "Unauthorized" });
    expect(errorLog).not.toHaveBeenCalled();
  });

  it("lets the right bearer through", () => {
    setEnv("CRON_SECRET", SECRET);
    expect(rejectUnlessCron(request("/api/record-price", `Bearer ${SECRET}`))).toBeNull();
  });
});

const ROUTES = [
  ["/api/record-price", recordPrice],
  ["/api/momentum-week", momentumWeek],
  ["/api/payment-reminders", paymentReminders],
] as const;

describe.each(ROUTES)("%s", (path, GET) => {
  it.each([
    ["no header", undefined],
    ["Bearer undefined", "Bearer undefined"],
    ["an empty bearer", "Bearer "],
    ["what would be the right bearer", `Bearer ${SECRET}`],
  ])("is closed while CRON_SECRET is unset: %s", async (_label, header) => {
    const res = await GET(request(path, header));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
    expectNothingRan();
  });

  it("is closed while CRON_SECRET is empty", async () => {
    setEnv("CRON_SECRET", "");
    const res = await GET(request(path, "Bearer "));
    expect(res.status).toBe(401);
    expectNothingRan();
  });

  it.each([
    ["no header", undefined],
    ["a wrong bearer", "Bearer not-the-secret"],
  ])("refuses %s when the secret is set", async (_label, header) => {
    setEnv("CRON_SECRET", SECRET);
    const res = await GET(request(path, header));
    expect(res.status).toBe(401);
    expectNothingRan();
  });
});

describe("the bearer Vercel sends still gets through", () => {
  beforeEach(() => setEnv("CRON_SECRET", SECRET));

  it("/api/momentum-week runs the snapshot", async () => {
    const res = await momentumWeek(request("/api/momentum-week?dryRun=1", `Bearer ${SECRET}`));
    expect(res.status).toBe(200);
    expect(mocks.runMomentumWeekSnapshot).toHaveBeenCalledWith({ dryRun: true });
  });

  it("/api/record-price reads the price and records it", async () => {
    setEnv("GOOGLE_SERVICE_ACCOUNT_JSON", "{}");
    setEnv("SHEET_ID", "test-sheet");
    setEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.test");
    setEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    setEnv("PAYMENT_REMINDER_SECRET", "rpc-secret");

    const res = await recordPrice(request("/api/record-price", `Bearer ${SECRET}`));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({ success: true, price: 12.34, recorded_at: "2026-12-12" });
    expect(mocks.sheetsGet).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "record_price_cron",
      expect.objectContaining({ p_price: 12.34, p_secret: "rpc-secret" }),
    );
  });

  it("/api/record-price still finds the price after rows are added above it", async () => {
    setEnv("GOOGLE_SERVICE_ACCOUNT_JSON", "{}");
    setEnv("SHEET_ID", "test-sheet");
    setEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.test");
    setEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    mocks.sheetsGet.mockResolvedValueOnce(irfTab([["", "Depozitlər", "", "₼0.00"]]));

    const res = await recordPrice(request("/api/record-price", `Bearer ${SECRET}`));

    expect(res.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "record_price_cron",
      expect.objectContaining({ p_price: 12.34 }),
    );
  });

  it("/api/record-price records nothing when the price cell is blank", async () => {
    setEnv("GOOGLE_SERVICE_ACCOUNT_JSON", "{}");
    setEnv("SHEET_ID", "test-sheet");
    mocks.sheetsGet.mockResolvedValueOnce(irfTab([], ""));

    const res = await recordPrice(request("/api/record-price", `Bearer ${SECRET}`));

    expect(res.status).toBe(500);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("/api/payment-reminders gets past the guard to its own configuration check", async () => {
    // No Supabase variables in this test: the route's next stop is its 503,
    // which only a request that passed the bearer guard can see.
    const res = await paymentReminders(request("/api/payment-reminders", `Bearer ${SECRET}`));
    expect(res.status).toBe(503);
    expect(mocks.getBankAccounts).not.toHaveBeenCalled();
  });
});
