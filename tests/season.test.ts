import { describe, expect, it } from "vitest";
import { countdownParts, seasonAt } from "@/lib/season";

/** A moment on Baku's clock (UTC+4 all year). */
const baku = (iso: string) => Date.parse(`${iso}+04:00`);

describe("seasonAt", () => {
  it("runs from 15 December to the end of 10 January, by Baku's calendar", () => {
    expect(seasonAt(baku("2026-12-14T23:59:59"))).toBeNull();
    expect(seasonAt(baku("2026-12-15T00:00:00"))?.year).toBe(2027);
    expect(seasonAt(baku("2027-01-10T23:59:59"))?.year).toBe(2027);
    expect(seasonAt(baku("2027-01-11T00:00:00"))).toBeNull();
    expect(seasonAt(baku("2027-07-01T12:00:00"))).toBeNull();
  });

  it("turns at midnight in Baku, not in London", () => {
    const midnight = baku("2027-01-01T00:00:00");
    const before = seasonAt(midnight - 1);
    expect(before).toEqual({
      year: 2027,
      newYearMs: midnight,
      phase: "before",
      greeting: false,
    });
    expect(seasonAt(midnight)).toEqual({
      year: 2027,
      newYearMs: midnight,
      phase: "after",
      greeting: true,
    });
  });

  it("greets on its own for three days only", () => {
    expect(seasonAt(baku("2027-01-03T23:59:59"))?.greeting).toBe(true);
    expect(seasonAt(baku("2027-01-04T00:00:00"))?.greeting).toBe(false);
  });

  it("comes back every year without being told", () => {
    for (let year = 2027; year <= 2060; year++) {
      const eve = seasonAt(baku(`${year - 1}-12-31T12:00:00`));
      expect(eve).toMatchObject({ year, phase: "before" });
      expect(eve?.newYearMs).toBe(baku(`${year}-01-01T00:00:00`));
      expect(seasonAt(baku(`${year}-06-15T12:00:00`))).toBeNull();
    }
  });
});

describe("countdownParts", () => {
  it("splits the time left into days and a clock", () => {
    expect(countdownParts(5 * 86_400_000 + (11 * 3600 + 2 * 60 + 32) * 1000)).toEqual({
      days: 5,
      clock: "11:02:32",
    });
  });

  it("shows the last second until it is over", () => {
    expect(countdownParts(1).clock).toBe("00:00:01");
    expect(countdownParts(1000).clock).toBe("00:00:01");
    expect(countdownParts(1001).clock).toBe("00:00:02");
    expect(countdownParts(0)).toEqual({ days: 0, clock: "00:00:00" });
    expect(countdownParts(-5000)).toEqual({ days: 0, clock: "00:00:00" });
  });
});
