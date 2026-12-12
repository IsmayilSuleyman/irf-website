import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BankAccount } from "@/lib/bank";

// /api/admin/debt-notice answers 404 when a name has no bank account, or
// has one with nothing unpaid. Those answers used to come before any admin
// check, so every signed-in login could ask them. The admin gate now comes
// first: a non-admin gets the same 403 whatever it asks, and the bank Sheet
// is not read for it.

const h = vi.hoisted(() => ({
  session: {
    user: { id: "user-1" } as { id: string } | null,
    // What is_fund_admin answers: a value, or "error" for a failed RPC.
    admin: true as unknown,
  },
  rpc: vi.fn(),
  getBankAccounts: vi.fn(),
  getBankAccountByName: vi.fn(),
  sendPushAll: vi.fn(async () => undefined),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: h.session.user } }) },
    rpc: h.rpc,
  }),
}));
vi.mock("@/lib/bank", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/bank")>()),
  getBankAccounts: h.getBankAccounts,
  getBankAccountByName: h.getBankAccountByName,
}));
vi.mock("@/lib/push", () => ({ sendPushAll: h.sendPushAll }));

import { POST } from "@/app/api/admin/debt-notice/route";

function account(over: Partial<BankAccount> = {}): BankAccount {
  return {
    annualRatePct: null,
    depositedAzn: 0,
    maturityBonusAzn: null,
    maturityDate: null,
    monthlyPaymentAzn: 100,
    name: "BORCALAN A",
    netAzn: -300,
    nextPaymentDate: "2026-12-31",
    outstandingLoanAzn: 300,
    paymentSchedule: [
      { amountAzn: 100, date: "2026-11-30", label: null, status: "Ödənildi" },
      { amountAzn: 100, date: "2026-12-31", label: null, status: "Planlaşdırılır" },
    ],
    termMonths: null,
    updatedAt: null,
    ...over,
  };
}

function post(body: unknown | string): Request {
  return new Request("https://site.test/api/admin/debt-notice", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const rpcNames = () => h.rpc.mock.calls.map((c) => c[0]);

beforeEach(() => {
  vi.clearAllMocks();
  h.session.user = { id: "user-1" };
  h.session.admin = true;
  h.rpc.mockImplementation(async (fn: string) => {
    if (fn === "is_fund_admin") {
      return h.session.admin === "error"
        ? { data: null, error: { message: "boom", code: "XX000" } }
        : { data: h.session.admin, error: null };
    }
    if (fn === "admin_send_debt_notice") {
      return { data: { sent: true, unread: 1, subs: [] }, error: null };
    }
    throw new Error(`unexpected rpc ${fn}`);
  });
  h.getBankAccounts.mockResolvedValue([account()]);
  h.getBankAccountByName.mockImplementation(async (name: string) =>
    name === "BORCALAN A" ? account() : undefined,
  );
});

describe("POST /api/admin/debt-notice", () => {
  it("turns a signed-out request away before anything else", async () => {
    h.session.user = null;
    const res = await POST(post({ holderName: "BORCALAN A" }));

    expect(res.status).toBe(401);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.getBankAccountByName).not.toHaveBeenCalled();
  });

  // Every one of these used to get a different answer from the route.
  it.each([
    ["a name that has an unpaid instalment", { holderName: "BORCALAN A" }],
    ["a name that has no account", { holderName: "NOBODY" }],
    ["everyone", { all: true }],
    ["an empty request", {}],
    ["a body that is not JSON", "not json"],
  ])("gives a non-admin the same 403 for %s, without reading the Sheet", async (_label, body) => {
    h.session.admin = false;
    const res = await POST(post(body));

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "İcazə yoxdur." });
    expect(h.getBankAccounts).not.toHaveBeenCalled();
    expect(h.getBankAccountByName).not.toHaveBeenCalled();
    expect(h.sendPushAll).not.toHaveBeenCalled();
    expect(rpcNames()).toEqual(["is_fund_admin"]);
  });

  it.each([
    ["the admin check fails", "error"],
    ["the admin check answers nothing", null],
    ["the admin check answers something that is not exactly true", "true"],
  ])("fails closed when %s", async (_label, answer) => {
    h.session.admin = answer;
    const res = await POST(post({ holderName: "BORCALAN A" }));

    expect(res.status).toBe(403);
    expect(h.getBankAccountByName).not.toHaveBeenCalled();
    expect(rpcNames()).toEqual(["is_fund_admin"]);
  });

  it("still tells the admin when the name has no account", async () => {
    const res = await POST(post({ holderName: "NOBODY" }));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Borclu tapılmadı." });
    expect(rpcNames()).toEqual(["is_fund_admin"]);
  });

  it("still tells the admin when nothing is unpaid", async () => {
    h.getBankAccountByName.mockResolvedValue(
      account({
        paymentSchedule: [
          { amountAzn: 100, date: "2026-11-30", label: null, status: "Ödənildi" },
        ],
      }),
    );
    const res = await POST(post({ holderName: "BORCALAN A" }));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: "Bu borclu üçün ödənilməmiş ödəniş tapılmadı.",
    });
    expect(rpcNames()).toEqual(["is_fund_admin"]);
  });

  it("sends the admin's notice for the earliest unpaid instalment", async () => {
    const res = await POST(post({ holderName: "BORCALAN A" }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 1, skipped: 0, total: 1, errors: [] });
    expect(rpcNames()).toEqual(["is_fund_admin", "admin_send_debt_notice"]);
    expect(h.rpc).toHaveBeenLastCalledWith(
      "admin_send_debt_notice",
      expect.objectContaining({
        p_holder_name: "BORCALAN A",
        p_title: "Ödəniş xatırlatması",
        p_body: expect.stringContaining("dekabr"),
      }),
    );
  });

  it("reaches every borrower when the admin asks for all", async () => {
    h.getBankAccounts.mockResolvedValue([
      account(),
      account({ name: "BORCALAN B" }),
      account({ name: "DEPOSITOR", outstandingLoanAzn: 0, paymentSchedule: [] }),
    ]);
    const res = await POST(post({ all: true }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 2, skipped: 0, total: 2, errors: [] });
  });
});
