import { describe, expect, it } from "vitest";
import {
  currentUsRegularSession,
  currentUsSession,
  isUsMarketOpen,
  lastUsEveningMs,
  nextUsNightSessionStart,
  usClosedReason,
  usCountdown,
} from "@/lib/marketHours";

// Instants are UTC; New York is EDT (UTC-4) in August, EST (UTC-5) in
// December. 2026-08-26 is a Wednesday; 23/5 trading started Sunday
// 2026-12-06 (night sessions 21:00–04:00 ET before each trading day).
const at = (iso: string) => new Date(iso);

describe("currentUsSession", () => {
  it("returns null during the regular session (summer)", () => {
    expect(currentUsSession(at("2026-08-26T15:00:00Z"))).toBeNull(); // 11:00 EDT
    expect(currentUsRegularSession(at("2026-08-26T15:00:00Z"))).toBe(true);
  });

  it("maps the extended windows (summer)", () => {
    expect(currentUsSession(at("2026-08-26T09:00:00Z"))).toBe("pre"); // 05:00 EDT
    expect(currentUsSession(at("2026-08-26T21:00:00Z"))).toBe("post"); // 17:00 EDT
    expect(currentUsSession(at("2026-08-27T01:00:00Z"))).toBe("overnight"); // 21:00 EDT Wed
  });

  it("flips exactly at the 09:30 ET open", () => {
    expect(currentUsSession(at("2026-08-26T13:29:00Z"))).toBe("pre");
    expect(currentUsSession(at("2026-08-26T13:30:00Z"))).toBeNull();
  });

  it("flips exactly at the 16:00 ET close", () => {
    expect(currentUsSession(at("2026-08-26T19:59:00Z"))).toBeNull();
    expect(currentUsSession(at("2026-08-26T20:00:00Z"))).toBe("post");
  });

  it("treats weekends as closed all day", () => {
    expect(currentUsSession(at("2026-08-29T15:00:00Z"))).toBe("closed"); // Saturday
    expect(currentUsRegularSession(at("2026-08-29T15:00:00Z"))).toBe(false);
  });

  it("treats market holidays as closed all day", () => {
    // Labor Day 2026 (Mon Sep 7), mid-"session" hours.
    expect(currentUsSession(at("2026-09-07T15:00:00Z"))).toBe("closed");
    expect(isUsMarketOpen(at("2026-09-07T15:00:00Z"))).toBe(false);
    // Christmas 2026 (Fri Dec 25).
    expect(currentUsSession(at("2026-12-25T16:00:00Z"))).toBe("closed");
  });

  it("handles winter (EST) offsets", () => {
    // Mon 2026-12-28, 10:00 EST = 15:00 UTC — regular session.
    expect(currentUsSession(at("2026-12-28T15:00:00Z"))).toBeNull();
    // 05:00 EST = 10:00 UTC — pre-market.
    expect(currentUsSession(at("2026-12-28T10:00:00Z"))).toBe("pre");
  });

  it("opens the week's first night session at Sunday 21:00 ET", () => {
    expect(currentUsSession(at("2026-12-07T01:59:00Z"))).toBe("closed"); // Sun 20:59 EST
    expect(currentUsSession(at("2026-12-07T02:00:00Z"))).toBe("overnight"); // Sun 21:00
    expect(currentUsSession(at("2026-12-07T08:59:00Z"))).toBe("overnight"); // Mon 03:59
    expect(currentUsSession(at("2026-12-07T09:00:00Z"))).toBe("pre"); // Mon 04:00
  });

  it("pauses 20:00–21:00 ET between the after-market and the night", () => {
    expect(currentUsSession(at("2026-12-08T00:59:00Z"))).toBe("post"); // Mon 19:59 EST
    expect(currentUsSession(at("2026-12-08T01:00:00Z"))).toBe("closed"); // Mon 20:00
    expect(currentUsSession(at("2026-12-08T01:59:00Z"))).toBe("closed"); // Mon 20:59
    expect(currentUsSession(at("2026-12-08T02:00:00Z"))).toBe("overnight"); // Mon 21:00
    // Summer: 20:30 EDT is the pause too.
    expect(currentUsSession(at("2026-08-27T00:30:00Z"))).toBe("closed");
  });

  it("has no Friday night session", () => {
    expect(currentUsSession(at("2026-12-11T08:00:00Z"))).toBe("overnight"); // Fri 03:00 (Thu night)
    expect(currentUsSession(at("2026-12-12T01:00:00Z"))).toBe("closed"); // Fri 20:00
    expect(currentUsSession(at("2026-12-12T03:00:00Z"))).toBe("closed"); // Fri 22:00
    expect(currentUsSession(at("2026-12-12T07:00:00Z"))).toBe("closed"); // Sat 02:00
  });

  it("skips the night before a holiday and trades the holiday evening", () => {
    // Thu 2026-12-24 is a (half) trading day; Christmas has no night session.
    expect(currentUsSession(at("2026-12-24T22:00:00Z"))).toBe("post"); // Thu 17:00 EST
    expect(currentUsSession(at("2026-12-25T03:00:00Z"))).toBe("closed"); // Thu 22:00
    // MLK Day 2027 (Mon Jan 18): closed Sunday night and all day Monday,
    // then Monday evening's session runs into Tuesday.
    expect(currentUsSession(at("2027-01-18T03:00:00Z"))).toBe("closed"); // Sun 22:00 EST
    expect(currentUsSession(at("2027-01-18T17:00:00Z"))).toBe("closed"); // Mon 12:00
    expect(currentUsSession(at("2027-01-19T02:30:00Z"))).toBe("overnight"); // Mon 21:30
    expect(currentUsSession(at("2027-01-19T07:00:00Z"))).toBe("overnight"); // Tue 02:00
  });

  it("agrees with isUsMarketOpen everywhere", () => {
    const samples = [
      "2026-08-26T09:00:00Z",
      "2026-08-26T15:00:00Z",
      "2026-08-26T21:00:00Z",
      "2026-08-29T15:00:00Z",
      "2026-09-07T15:00:00Z",
      "2026-12-08T03:00:00Z",
      "2026-12-28T15:00:00Z",
    ];
    for (const s of samples) {
      expect(currentUsSession(at(s)) === null).toBe(isUsMarketOpen(at(s)));
    }
  });
});

describe("usClosedReason", () => {
  it("names the weekday pause", () => {
    expect(usClosedReason(at("2026-12-08T01:30:00Z"))).toBe("pause"); // Mon 20:30 EST
  });

  it("names the weekend, from Friday 20:00 through Sunday 21:00", () => {
    expect(usClosedReason(at("2026-12-12T01:30:00Z"))).toBe("weekend"); // Fri 20:30
    expect(usClosedReason(at("2026-12-12T15:00:00Z"))).toBe("weekend"); // Sat
    expect(usClosedReason(at("2026-12-07T01:30:00Z"))).toBe("weekend"); // Sun 20:30
  });

  it("names holidays, including the eve and the holiday's own pause", () => {
    expect(usClosedReason(at("2026-12-25T16:00:00Z"))).toBe("holiday"); // Christmas
    expect(usClosedReason(at("2026-12-25T03:00:00Z"))).toBe("holiday"); // Thu 22:00 eve
    expect(usClosedReason(at("2027-01-19T01:30:00Z"))).toBe("holiday"); // MLK 20:30
  });

  it("is null while any session is on", () => {
    expect(usClosedReason(at("2026-12-08T03:00:00Z"))).toBeNull(); // night
    expect(usClosedReason(at("2026-12-08T15:00:00Z"))).toBeNull(); // regular
    expect(usClosedReason(at("2026-12-08T10:00:00Z"))).toBeNull(); // pre
  });
});

describe("nextUsNightSessionStart", () => {
  it("is tonight's 21:00 during the pause", () => {
    expect(nextUsNightSessionStart(at("2026-12-08T01:30:00Z")).toISOString()).toBe(
      "2026-12-08T02:00:00.000Z",
    );
  });

  it("skips the weekend to Sunday 21:00", () => {
    expect(nextUsNightSessionStart(at("2026-12-12T01:30:00Z")).toISOString()).toBe(
      "2026-12-14T02:00:00.000Z",
    );
  });

  it("skips holidays to the evening before the next trading day", () => {
    // Christmas Eve → Sunday Dec 27, 21:00 EST.
    expect(nextUsNightSessionStart(at("2026-12-25T03:00:00Z")).toISOString()).toBe(
      "2026-12-28T02:00:00.000Z",
    );
    // Friday before MLK Day → the holiday evening, Mon Jan 18, 21:00 EST.
    expect(nextUsNightSessionStart(at("2027-01-16T01:30:00Z")).toISOString()).toBe(
      "2027-01-19T02:00:00.000Z",
    );
  });

  it("lands on 21:00 New York time across the spring DST switch", () => {
    // Sat 2027-03-13 (EST) → Sun 2027-03-14 21:00 EDT = 01:00 UTC.
    expect(nextUsNightSessionStart(at("2027-03-13T17:00:00Z")).toISOString()).toBe(
      "2027-03-15T01:00:00.000Z",
    );
  });
});

describe("lastUsEveningMs", () => {
  const evening = Date.parse("2026-12-08T01:00:00Z"); // Mon 20:00 EST
  it("anchors the running night session at its 20:00", () => {
    expect(lastUsEveningMs(at("2026-12-08T03:00:00Z"))).toBe(evening); // Mon 22:00
    expect(lastUsEveningMs(at("2026-12-08T07:00:00Z"))).toBe(evening); // Tue 02:00
    expect(lastUsEveningMs(at("2026-12-08T10:00:00Z"))).toBe(evening); // Tue 05:00
  });
  it("includes 20:00 itself", () => {
    expect(lastUsEveningMs(at("2026-12-08T01:00:00Z"))).toBe(evening);
  });
  it("follows EDT in summer", () => {
    expect(lastUsEveningMs(at("2026-08-27T02:00:00Z"))).toBe(
      Date.parse("2026-08-27T00:00:00Z"),
    );
  });
});

describe("usCountdown", () => {
  it("counts to the close during regular hours", () => {
    const c = usCountdown(at("2026-12-08T15:00:00Z")); // Tue 10:00 EST
    expect(c).toMatchObject({ session: null, target: "close" });
    expect(c.at.toISOString()).toBe("2026-12-08T21:00:00.000Z");
  });

  it("counts to the regular open from the night session", () => {
    const c = usCountdown(at("2026-12-08T03:00:00Z")); // Mon 22:00 EST
    expect(c).toMatchObject({ session: "overnight", target: "open" });
    expect(c.at.toISOString()).toBe("2026-12-08T14:30:00.000Z");
  });

  it("counts to the next night session while nothing trades", () => {
    const pause = usCountdown(at("2026-12-08T01:30:00Z"));
    expect(pause).toMatchObject({ session: "closed", target: "night" });
    expect(pause.at.toISOString()).toBe("2026-12-08T02:00:00.000Z");
    const saturday = usCountdown(at("2026-12-12T15:00:00Z"));
    expect(saturday.at.toISOString()).toBe("2026-12-14T02:00:00.000Z");
  });
});
