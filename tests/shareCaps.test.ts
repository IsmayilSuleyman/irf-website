import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  capRoom,
  getShareCaps,
  parseShareCaps,
  shareCapsFromRow,
  shareCapsPayload,
} from "@/lib/shareCaps";

// Tənzimləmələr → Pay limitləri. The fund here is invented: 500 shares, 40
// of them with other people, 5 of those with external members.

const ROW = {
  total_units: 500,
  float_cap_pct: 0.1,
  external_cap_pct: 0.02,
  others_units: 40,
  external_units: 5,
};
const CAPS = {
  totalUnits: 500,
  othersPct: 10,
  externalPct: 2,
  othersUnits: 40,
  externalUnits: 5,
};

describe("parseShareCaps", () => {
  it("reads both limits the way they are typed", () => {
    expect(parseShareCaps("15", "3")).toEqual({ othersPct: 15, externalPct: 3 });
    expect(parseShareCaps(" 7,25 % ", "2.5%")).toEqual({
      othersPct: 7.25,
      externalPct: 2.5,
    });
  });

  it("accepts the ends of the range and two equal limits", () => {
    expect(parseShareCaps("100", "0")).toEqual({ othersPct: 100, externalPct: 0 });
    expect(parseShareCaps("0", "0")).toEqual({ othersPct: 0, externalPct: 0 });
    expect(parseShareCaps("5", "5")).toEqual({ othersPct: 5, externalPct: 5 });
  });

  it("refuses an external limit above the total it is part of", () => {
    expect(parseShareCaps("5", "6")).toEqual({
      error: "Kənar üzvlərin limiti ümumi limitdən çox ola bilməz.",
    });
  });

  it.each(["", " ", "101", "100,01", "-1", "2,555", "1e1", "on", "NaN", "10 20"])(
    "refuses %j in either field",
    (bad) => {
      const error = "Limitləri 0–100 arası faizlə yazın — məsələn 10 və ya 2,5.";
      expect(parseShareCaps(bad, "0")).toEqual({ error });
      expect(parseShareCaps("100", bad)).toEqual({ error });
    },
  );
});

describe("shareCapsPayload", () => {
  it("sends clean fractions, not binary-float dust", () => {
    expect(shareCapsPayload({ othersPct: 7.25, externalPct: 2.3 })).toEqual({
      p_float_cap_pct: 0.0725,
      p_external_cap_pct: 0.023,
    });
  });

  it("reads back what it wrote, for every hundredth of a percent", () => {
    for (let i = 0; i <= 10_000; i++) {
      const p = i / 100;
      const sent = shareCapsPayload({ othersPct: p, externalPct: p });
      const back = shareCapsFromRow({
        ...ROW,
        float_cap_pct: sent.p_float_cap_pct,
        external_cap_pct: sent.p_external_cap_pct,
      });
      if (back?.othersPct !== p || back?.externalPct !== p) {
        throw new Error(`${p}% came back as ${back?.othersPct}%`);
      }
    }
  });
});

describe("capRoom", () => {
  it("turns a limit into shares and says what is left", () => {
    expect(capRoom(500, 10, 40)).toEqual({ limit: 50, free: 10, over: 0 });
    expect(capRoom(500, 10, 50)).toEqual({ limit: 50, free: 0, over: 0 });
  });

  it("never shows room below zero, but says by how much it is over", () => {
    expect(capRoom(500, 5, 40)).toEqual({ limit: 25, free: 0, over: 15 });
  });

  it("does not let float dust read as a leftover share", () => {
    // 700 × 7 / 100 and 0,1 + 0,2 are not exact in binary.
    expect(capRoom(700, 7, 49)).toEqual({ limit: 49, free: 0, over: 0 });
    expect(capRoom(3, 10, 0.1 + 0.2)).toEqual({ limit: 0.3, free: 0, over: 0 });
  });
});

describe("shareCapsFromRow", () => {
  it("reads the database's answer, numbers or text", () => {
    expect(shareCapsFromRow(ROW)).toEqual(CAPS);
    expect(
      shareCapsFromRow({ ...ROW, float_cap_pct: "0.1000", others_units: "40.0" }),
    ).toEqual(CAPS);
  });

  it("refuses an answer with a figure missing", () => {
    expect(shareCapsFromRow(null)).toBeNull();
    for (const key of Object.keys(ROW)) {
      expect(shareCapsFromRow({ ...ROW, [key]: null })).toBeNull();
    }
  });
});

describe("getShareCaps", () => {
  const client = (rpc: () => unknown) =>
    ({ rpc: vi.fn(rpc) }) as unknown as SupabaseClient;
  afterEach(() => vi.restoreAllMocks());

  it("answers with the caps", async () => {
    const supabase = client(async () => ({ data: ROW, error: null }));
    expect(await getShareCaps(supabase)).toEqual({ status: "ready", caps: CAPS });
    expect(supabase.rpc).toHaveBeenCalledWith("admin_share_caps");
  });

  it("is pending until the migration has been applied", async () => {
    const supabase = client(async () => ({
      data: null,
      error: { code: "PGRST202", message: "Could not find the function" },
    }));
    expect(await getShareCaps(supabase)).toEqual({ status: "pending", caps: null });
  });

  it("fails without throwing on anything else", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const failed = { status: "failed", caps: null };
    expect(
      await getShareCaps(
        client(async () => ({ data: null, error: { code: "42501", message: "no" } })),
      ),
    ).toEqual(failed);
    expect(await getShareCaps(client(async () => ({ data: null, error: null })))).toEqual(
      failed,
    );
    expect(
      await getShareCaps(
        client(async () => {
          throw new Error("offline");
        }),
      ),
    ).toEqual(failed);
    expect(warn).toHaveBeenCalledTimes(3);
  });
});
