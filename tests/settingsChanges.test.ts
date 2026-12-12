import { describe, expect, it } from "vitest";
import {
  describeSettingChange,
  formatBakuDateTime,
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

  it("still shows a setting it does not know", () => {
    expect(
      describeSettingChange({ setting: "float_cap_pct", oldValue: 0.1, newValue: 0.15 }),
    ).toEqual({ label: "float_cap_pct", lines: ["0.1 → 0.15"] });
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
