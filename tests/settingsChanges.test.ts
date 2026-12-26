import { describe, expect, it } from "vitest";
import {
  describeSettingChange,
  formatBakuDateTime,
  historyEntries,
  type SettingChange,
} from "@/lib/settingsChanges";

// The rows of public.settings_changes as the database writes them: the
// commission as a fraction, a rate table as [{term_months, annual_rate_pct}].

const rates = (...rows: [number, number][]) =>
  rows.map(([term_months, annual_rate_pct]) => ({ term_months, annual_rate_pct }));

describe("describeSettingChange", () => {
  it("shows a commission change as percentages", () => {
    expect(
      describeSettingChange({ setting: "commission", oldValue: 0.03, newValue: 0.025 }),
    ).toEqual({ label: "Pay komissiyası", lines: ["3% → 2,5%"] });
  });

  it("keeps two decimals of a commission and survives a missing old value", () => {
    expect(
      describeSettingChange({ setting: "commission", oldValue: null, newValue: 0.0275 })
        .lines,
    ).toEqual(["— → 2,75%"]);
  });

  it("lists only the terms of a rate table that moved", () => {
    const d = describeSettingChange({
      setting: "deposit_rates",
      oldValue: rates([3, 12], [6, 13], [9, 14], [12, 15]),
      newValue: rates([3, 12], [6, 13.5], [12, 15], [24, 16]),
    });
    expect(d.label).toBe("Depozit faizləri");
    expect(d.lines).toEqual([
      "6 ay: 13% → 13,5%",
      "9 ay: 14% (silindi)",
      "24 ay: 16% (yeni)",
    ]);
  });

  it("treats a first save (nothing before it) as all-new terms", () => {
    const d = describeSettingChange({
      setting: "credit_rates",
      oldValue: null,
      newValue: rates([12, 13], [1, 9]),
    });
    expect(d.label).toBe("Kredit faizləri");
    expect(d.lines).toEqual(["1 ay: 9% (yeni)", "12 ay: 13% (yeni)"]);
  });

  it("reads rates the database returned as text", () => {
    expect(
      describeSettingChange({
        setting: "credit_rates",
        oldValue: [{ term_months: 6, annual_rate_pct: "11.00" }],
        newValue: [{ term_months: 6, annual_rate_pct: "11.25" }],
      }).lines,
    ).toEqual(["6 ay: 11% → 11,25%"]);
  });

  it("never renders an empty row", () => {
    expect(
      describeSettingChange({
        setting: "deposit_rates",
        oldValue: rates([3, 12]),
        newValue: rates([3, 12]),
      }).lines,
    ).toEqual(["—"]);
  });

  it("names the ownership cap that moved, and only that one", () => {
    const caps = (float_cap_pct: number, external_cap_pct: number) => ({
      float_cap_pct,
      external_cap_pct,
    });
    const lines = (oldValue: unknown, newValue: unknown) =>
      describeSettingChange({ setting: "share_caps", oldValue, newValue });
    expect(lines(caps(0.1, 0.02), caps(0.15, 0.03))).toEqual({
      label: "Pay limitləri",
      lines: ["İsmayıldan başqa hamı: 10% → 15%", "Kənar üzvlər: 2% → 3%"],
    });
    expect(lines(caps(0.1, 0.02), caps(0.1, 0.0125)).lines).toEqual([
      "Kənar üzvlər: 2% → 1,25%",
    ]);
    expect(lines(null, caps(0.1, 0)).lines).toEqual([
      "İsmayıldan başqa hamı: — → 10%",
      "Kənar üzvlər: — → 0%",
    ]);
    expect(lines(caps(0.1, 0.02), caps(0.1, 0.02)).lines).toEqual(["—"]);
  });

  it("still shows a setting it does not know", () => {
    expect(
      describeSettingChange({ setting: "some_new_pct", oldValue: 0.1, newValue: 0.15 }),
    ).toEqual({ label: "some_new_pct", lines: ["0.1 → 0.15"] });
  });
});

// What reprice_bank_rates and set_bank_rate_policy write (migration
// dynamic_bank_rates): { liquidity_pct, snapshot_date, rates } per repriced
// table, and the rule's settings as one object.

const CREDIT_LOW = rates(
  [1, 12], [2, 12], [3, 12], [4, 13], [5, 13], [6, 13],
  [7, 14], [8, 14], [9, 15], [10, 15], [11, 15], [12, 16],
);
const CREDIT_HIGH = CREDIT_LOW.map((r) => ({ ...r, annual_rate_pct: r.annual_rate_pct + 0.5 }));

const policy = (over: Record<string, unknown> = {}) => ({
  auto: false,
  full_liquidity_pct: 60,
  empty_liquidity_pct: 0,
  step_pct: 0.5,
  credit_min_pct: 9,
  credit_max_pct: 18,
  deposit_min_pct: 11,
  deposit_max_pct: 16,
  credit_ladder: [
    { term_months: 1, premium_pct: 0 },
    { term_months: 12, premium_pct: 4 },
  ],
  deposit_ladder: [
    { term_months: 3, premium_pct: 0 },
    { term_months: 12, premium_pct: 3 },
  ],
  ...over,
});

describe("describeSettingChange — liquidity-priced rates", () => {
  it("says the liquidity that moved a table, and the move as one span", () => {
    expect(
      describeSettingChange({
        setting: "credit_rates_auto",
        oldValue: { liquidity_pct: 31.25, rates: CREDIT_LOW },
        newValue: { liquidity_pct: 14.75, snapshot_date: "2026-12-04", rates: CREDIT_HIGH },
      }),
    ).toEqual({
      label: "Kredit faizləri · avtomatik",
      lines: ["Likvidlik 31,25% → 14,75%", "12–16% → 12,5–16,5%"],
    });
  });

  it("gives the liquidity as one figure on the first run", () => {
    expect(
      describeSettingChange({
        setting: "deposit_rates_auto",
        oldValue: { liquidity_pct: null, rates: rates([3, 12], [6, 13], [9, 14], [12, 15]) },
        newValue: {
          liquidity_pct: "21.37",
          snapshot_date: "2026-12-12",
          rates: rates([3, 12.5], [6, 13.5], [9, 14.5], [12, 15.5]),
        },
      }),
    ).toEqual({
      label: "Depozit faizləri · avtomatik",
      lines: ["Likvidlik 21,37%", "12–15% → 12,5–15,5%"],
    });
  });

  it("spells a table out when its terms changed too", () => {
    expect(
      describeSettingChange({
        setting: "deposit_rates_auto",
        oldValue: { liquidity_pct: 21.37, rates: rates([3, 12.5], [6, 13.5]) },
        newValue: { liquidity_pct: 21.37, rates: rates([3, 12.5], [6, 14], [7, 14], [24, 15]) },
      }).lines,
    ).toEqual(["Likvidlik 21,37%", "6 ay: 13,5% → 14%", "7 ay: 14% (yeni)", "24 ay: 15% (yeni)"]);
  });

  it("folds neighbouring months that moved alike", () => {
    expect(
      describeSettingChange({
        setting: "credit_rates_auto",
        oldValue: { liquidity_pct: 20, rates: rates([1, 9], [2, 9], [3, 9], [4, 10]) },
        newValue: { liquidity_pct: 20, rates: rates([1, 10], [2, 10], [3, 10], [4, 10]) },
      }).lines,
    ).toEqual(["Likvidlik 20%", "1–3 ay: 9% → 10%"]);
  });

  it("describes what a save of the rule changed", () => {
    expect(
      describeSettingChange({
        setting: "bank_rate_policy",
        oldValue: policy(),
        newValue: policy({
          auto: true,
          credit_max_pct: 17,
          full_liquidity_pct: 50,
          step_pct: 0.25,
          deposit_ladder: [{ term_months: 3, premium_pct: 0 }],
        }),
      }),
    ).toEqual({
      label: "Faiz qaydası",
      lines: [
        "Avtomatik rejim: bağlı → açıq",
        "Kredit həddi: 9–18% → 9–17%",
        "Depozit müddətləri dəyişdi",
        "Likvidlik aralığı: 0–60% → 0–50%",
        "Addım: 0,5 → 0,25",
      ],
    });
  });

  it("copes with a rule saved for the first time, or unreadable", () => {
    expect(
      describeSettingChange({ setting: "bank_rate_policy", oldValue: null, newValue: policy() })
        .lines,
    ).toEqual(["Avtomatik rejim: bağlı"]);
    expect(
      describeSettingChange({ setting: "bank_rate_policy", oldValue: null, newValue: "?" }).lines,
    ).toEqual(["—"]);
  });
});

describe("historyEntries", () => {
  const row = (
    id: number,
    changedAt: string,
    setting: string,
    oldValue: unknown,
    newValue: unknown,
  ): SettingChange => ({ id, changedAt, setting, oldValue, newValue });

  const night = "2026-12-04T21:05:03.120Z";
  const depositLow = rates([3, 12], [6, 13], [9, 14], [12, 15]);
  const depositHigh = rates([3, 12.5], [6, 13.5], [9, 14.5], [12, 15.5]);
  // Newest first, as getSettingsChanges returns them: the deposit row of a
  // repricing is written after the credit one.
  const changes: SettingChange[] = [
    row(9, night, "deposit_rates_auto",
      { liquidity_pct: 35.48, rates: depositLow },
      { liquidity_pct: 14.75, rates: depositHigh }),
    row(8, night, "credit_rates_auto",
      { liquidity_pct: 35.48, rates: CREDIT_LOW },
      { liquidity_pct: 14.75, rates: CREDIT_HIGH }),
    row(7, "2026-12-03T10:00:00Z", "commission", 0.03, 0.025),
    row(6, "2026-12-02T21:05:01Z", "credit_rates_auto",
      { liquidity_pct: 31.25, rates: CREDIT_HIGH },
      { liquidity_pct: 35.48, rates: CREDIT_LOW }),
  ];

  it("reads one night's two tables as one entry, credit first", () => {
    expect(historyEntries(changes)).toEqual([
      {
        key: "9+8",
        changedAt: night,
        label: "Faiz dərəcələri · avtomatik",
        lines: [
          "Likvidlik 35,48% → 14,75%",
          "Kredit 12–16% → 12,5–16,5%",
          "Depozit 12–15% → 12,5–15,5%",
        ],
      },
      { key: "7", changedAt: "2026-12-03T10:00:00Z", label: "Pay komissiyası", lines: ["3% → 2,5%"] },
      {
        key: "6",
        changedAt: "2026-12-02T21:05:01Z",
        label: "Kredit faizləri · avtomatik",
        lines: ["Likvidlik 31,25% → 35,48%", "12,5–16,5% → 12–16%"],
      },
    ]);
  });

  it("does not join rows written at different moments, or twice the same table", () => {
    const apart = [changes[0], { ...changes[1], changedAt: "2026-12-04T21:05:04Z" }];
    expect(historyEntries(apart).map((e) => e.key)).toEqual(["9", "8"]);
    const twice = [changes[0], { ...changes[0], id: 5 }];
    expect(historyEntries(twice).map((e) => e.key)).toEqual(["9", "5"]);
  });

  it("stops at the number of entries asked for — a pair counts once", () => {
    expect(historyEntries(changes, 2).map((e) => e.key)).toEqual(["9+8", "7"]);
    expect(historyEntries(changes, 1).map((e) => e.key)).toEqual(["9+8"]);
    expect(historyEntries([], 8)).toEqual([]);
  });
});

describe("formatBakuDateTime", () => {
  it("prints Baku wall-clock time (UTC+4)", () => {
    expect(formatBakuDateTime("2026-12-12T10:05:00Z")).toBe("12.12.2026 · 14:05");
  });

  it("rolls the date over at Baku midnight, not UTC midnight", () => {
    expect(formatBakuDateTime("2026-12-12T20:30:00+00:00")).toBe("13.12.2026 · 00:30");
  });

  it("returns nothing for a broken timestamp", () => {
    expect(formatBakuDateTime("not a date")).toBe("");
  });
});
