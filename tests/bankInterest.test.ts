import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  accrueAndGetBankInterest,
  getBankInterestState,
} from "@/lib/bankInterest";

// The daily-interest accrual is a server-only call: the database believes
// the deposit figure it is handed because the shared secret travels with
// it. These tests pin the three things that make that safe on this side —
// the secret and the verified login always go along, nothing is sent
// without the secret, and a failed accrual never breaks the page.

type Row = {
  accrual_date: string;
  amount_azn: number | string;
  settled_at: string | null;
};

type RpcError = { message: string; code?: string };

function fakeSupabase(
  opts: {
    rows?: Row[];
    rpcError?: RpcError | null;
    readError?: RpcError | null;
  } = {},
) {
  const calls: string[] = [];
  const filters: [string, unknown][] = [];
  const rpc = vi.fn(async (_fn: string, _args: Record<string, unknown>) => {
    calls.push("rpc");
    return { data: { accrued_days: 1 }, error: opts.rpcError ?? null };
  });
  const from = vi.fn((table: string) => {
    const query = {
      select: () => query,
      eq: (column: string, value: unknown) => {
        filters.push([column, value]);
        return query;
      },
      order: () => query,
      limit: async () => {
        calls.push(`read:${table}`);
        return opts.readError
          ? { data: null, error: opts.readError }
          : { data: opts.rows ?? [], error: null };
      },
    };
    return query;
  });
  return {
    client: { rpc, from } as unknown as SupabaseClient,
    rpc,
    calls,
    filters,
  };
}

// 14:00 in Baku on 12 December: "yesterday" is the 11th.
const NOW = new Date("2026-12-12T10:00:00Z");
const ROWS: Row[] = [
  { accrual_date: "2026-12-11", amount_azn: "0.2612", settled_at: null },
  { accrual_date: "2026-12-10", amount_azn: 0.2611, settled_at: null },
  { accrual_date: "2026-12-09", amount_azn: 0.4, settled_at: "2026-12-10T08:00:00Z" },
];

const SECRET = "test-only-secret-value";
let savedSecret: string | undefined;
let errorLog: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  savedSecret = process.env.PAYMENT_REMINDER_SECRET;
  process.env.PAYMENT_REMINDER_SECRET = SECRET;
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  if (savedSecret === undefined) delete process.env.PAYMENT_REMINDER_SECRET;
  else process.env.PAYMENT_REMINDER_SECRET = savedSecret;
  errorLog.mockRestore();
});

describe("accrueAndGetBankInterest", () => {
  it("sends the secret, the verified login, the Sheet name and the Sheet deposit", async () => {
    const db = fakeSupabase({ rows: ROWS });
    await accrueAndGetBankInterest(db.client, "user-1", "SHEET NAME", 1000, NOW);

    expect(db.rpc).toHaveBeenCalledTimes(1);
    expect(db.rpc).toHaveBeenCalledWith("accrue_bank_interest", {
      p_secret: SECRET,
      p_user_id: "user-1",
      p_holder_name: "SHEET NAME",
      p_deposit_azn: 1000,
    });
  });

  it("accrues first and reads afterwards, so today's credit shows on the same render", async () => {
    const db = fakeSupabase({ rows: ROWS });
    const state = await accrueAndGetBankInterest(db.client, "user-1", "SHEET NAME", 1000, NOW);

    expect(db.calls).toEqual(["rpc", "read:bank_interest_accruals"]);
    expect(db.filters).toEqual([["user_id", "user-1"]]);
    expect(state.available).toBe(true);
    expect(state.creditedTodayAzn).toBeCloseTo(0.2612, 10);
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
  ])("sends nothing when the secret is %s, and still shows the rows that exist", async (_label, value) => {
    if (value === undefined) delete process.env.PAYMENT_REMINDER_SECRET;
    else process.env.PAYMENT_REMINDER_SECRET = value;
    const db = fakeSupabase({ rows: ROWS });

    const state = await accrueAndGetBankInterest(db.client, "user-1", "SHEET NAME", 1000, NOW);

    expect(db.rpc).not.toHaveBeenCalled();
    expect(db.calls).toEqual(["read:bank_interest_accruals"]);
    expect(state.available).toBe(true);
    expect(state.unsettledAzn).toBeCloseTo(0.5223, 10);
    expect(errorLog).toHaveBeenCalledTimes(1);
  });

  it("never sends a negative deposit", async () => {
    const db = fakeSupabase();
    await accrueAndGetBankInterest(db.client, "user-1", "SHEET NAME", -40, NOW);

    expect(db.rpc.mock.calls[0][1]).toMatchObject({ p_deposit_azn: 0 });
  });

  it("a refused or missing RPC does not break the page: the existing rows are returned", async () => {
    // PGRST202 is what the site gets while the migration is not applied yet.
    const db = fakeSupabase({
      rows: ROWS,
      rpcError: { message: "Could not find the function", code: "PGRST202" },
    });

    const state = await accrueAndGetBankInterest(db.client, "user-1", "SHEET NAME", 1000, NOW);

    expect(state).toEqual({
      available: true,
      unsettledAzn: expect.closeTo(0.5223, 10),
      totalAzn: expect.closeTo(0.9223, 10),
      creditedTodayAzn: expect.closeTo(0.2612, 10),
    });
  });

  it("keeps the secret out of the server log", async () => {
    const db = fakeSupabase({ rpcError: { message: "not authorized", code: "42501" } });
    await accrueAndGetBankInterest(db.client, "user-1", "SHEET NAME", 1000, NOW);

    expect(errorLog).toHaveBeenCalled();
    expect(JSON.stringify(errorLog.mock.calls)).not.toContain(SECRET);
  });
});

describe("getBankInterestState", () => {
  it("splits unsettled from lifetime and names yesterday's earning as today's credit", async () => {
    const db = fakeSupabase({ rows: ROWS });
    const state = await getBankInterestState(db.client, "user-1", NOW);

    expect(state.available).toBe(true);
    expect(state.unsettledAzn).toBeCloseTo(0.2612 + 0.2611, 10);
    expect(state.totalAzn).toBeCloseTo(0.2612 + 0.2611 + 0.4, 10);
    expect(state.creditedTodayAzn).toBeCloseTo(0.2612, 10);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("counts the day in Baku time, not UTC", async () => {
    // 21:00 UTC on the 11th is already 01:00 on the 12th in Baku, so the
    // row earned on the 11th is the one credited "today".
    const db = fakeSupabase({ rows: ROWS });
    const lateEvening = await getBankInterestState(db.client, "user-1", new Date("2026-12-11T21:00:00Z"));
    expect(lateEvening.creditedTodayAzn).toBeCloseTo(0.2612, 10);

    // One hour earlier it is still the 11th in Baku: yesterday is the 10th.
    const before = await getBankInterestState(db.client, "user-1", new Date("2026-12-11T19:59:00Z"));
    expect(before.creditedTodayAzn).toBeCloseTo(0.2611, 10);
  });

  it("reports unavailable, with zeros, when the table cannot be read", async () => {
    const db = fakeSupabase({ readError: { message: "relation does not exist" } });
    expect(await getBankInterestState(db.client, "user-1", NOW)).toEqual({
      available: false,
      unsettledAzn: 0,
      totalAzn: 0,
      creditedTodayAzn: 0,
    });
  });
});
