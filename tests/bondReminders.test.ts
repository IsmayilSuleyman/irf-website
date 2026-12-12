import { beforeEach, describe, expect, it, vi } from "vitest";

const sent: Array<{ subs: unknown[]; payload: Record<string, unknown> }> = [];
vi.mock("@/lib/push", () => ({
  sendPushAll: vi.fn(async (subs: unknown[], payload: Record<string, unknown>) => {
    sent.push({ subs, payload });
  }),
}));

import {
  BOND_REMINDER_URL,
  previewBondPaymentReminders,
  syncBondPaymentReminders,
} from "@/lib/bondReminders";
import type { SupabaseClient } from "@supabase/supabase-js";

// A stand-in client whose rpc() answers like PostgREST does.
function client(
  rpc: (fn: string, args: Record<string, unknown>) => unknown,
): SupabaseClient {
  return { rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => rpc(fn, args)) } as unknown as SupabaseClient;
}

const sub = { endpoint: "https://push.example/1", p256dh: "k", auth: "a" };

// What PostgREST answers while the reminder migration is not applied.
const notInstalled = {
  data: null,
  error: {
    code: "PGRST202",
    message:
      "Could not find the function public.sync_bond_payment_reminders(p_secret) in the schema cache",
  },
};

describe("syncBondPaymentReminders", () => {
  beforeEach(() => {
    sent.length = 0;
  });

  it("pushes each new reminder to the settings card, tagged per payment", async () => {
    const sb = client((fn, args) => {
      expect(fn).toBe("sync_bond_payment_reminders");
      expect(args).toEqual({ p_secret: "s3cret" });
      return {
        data: {
          active: 2,
          deleted: 1,
          pushes: [
            { subs: [sub], title: "Kupon ödənişi yaxınlaşır", body: "İB-26003 …", unread: 3, tag: "irf-bond-due:x:coupon:2026-10-29" },
            // No device subscribed → nothing to send.
            { subs: [], title: "Bu gün kupon ödənişi", body: "…" },
          ],
        },
        error: null,
      };
    });
    const res = await syncBondPaymentReminders(sb, "s3cret");
    expect(res).toEqual({ active: 2, deleted: 1, pushed: 1 });
    expect(sent).toHaveLength(1);
    expect(sent[0].payload).toEqual({
      title: "Kupon ödənişi yaxınlaşır",
      body: "İB-26003 …",
      url: BOND_REMINDER_URL,
      unread: 3,
      tag: "irf-bond-due:x:coupon:2026-10-29",
    });
    expect(BOND_REMINDER_URL).toBe("/settings#istiqraz");
  });

  it("reports an RPC failure instead of throwing", async () => {
    const sb = client(() => ({ data: null, error: { message: "permission denied" } }));
    await expect(syncBondPaymentReminders(sb, "s")).resolves.toEqual({
      active: 0,
      deleted: 0,
      pushed: 0,
      error: "permission denied",
    });
    expect(sent).toHaveLength(0);
  });

  it("treats a database without the reminder functions as 'not installed', not an error", async () => {
    const sb = client(() => notInstalled);
    await expect(syncBondPaymentReminders(sb, "s")).resolves.toEqual({
      active: 0,
      deleted: 0,
      pushed: 0,
      missing: true,
    });
    expect(sent).toHaveLength(0);
  });

  it("reports a thrown client error instead of throwing", async () => {
    const sb = client(() => {
      throw new Error("network down");
    });
    const res = await syncBondPaymentReminders(sb, "s");
    expect(res.error).toContain("network down");
  });
});

describe("previewBondPaymentReminders", () => {
  it("asks for a dry run and returns the preview rows with their date", async () => {
    let seen: Record<string, unknown> | null = null;
    const sb = client((_fn, args) => {
      seen = args;
      return { data: { today: "2026-10-25", preview: [{ series: "İB-26002" }] }, error: null };
    });
    expect(await previewBondPaymentReminders(sb, "s")).toEqual({
      today: "2026-10-25",
      preview: [{ series: "İB-26002" }],
    });
    expect(seen).toEqual({ p_secret: "s", p_dry_run: true });
  });

  it("passes a simulated date through to the RPC", async () => {
    let seen: Record<string, unknown> | null = null;
    const sb = client((_fn, args) => {
      seen = args;
      return { data: { today: "2026-12-14", preview: [] }, error: null };
    });
    const res = await previewBondPaymentReminders(sb, "s", "2026-12-14");
    expect(seen).toEqual({ p_secret: "s", p_dry_run: true, p_today: "2026-12-14" });
    expect(res.today).toBe("2026-12-14");
  });

  it("says so when the migration is not applied yet", async () => {
    const sb = client(() => notInstalled);
    expect(await previewBondPaymentReminders(sb, "s")).toEqual({
      preview: null,
      missing: true,
    });
  });

  it("surfaces any other RPC failure", async () => {
    const sb = client(() => ({ data: null, error: { message: "not authorized" } }));
    expect(await previewBondPaymentReminders(sb, "s")).toEqual({
      preview: null,
      error: "not authorized",
    });
  });
});
