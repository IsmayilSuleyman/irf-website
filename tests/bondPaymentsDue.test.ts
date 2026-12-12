import { describe, expect, it } from "vitest";
import {
  addMonthsIso,
  bakuDateOf,
  bakuToday,
  bondHolders,
  bondPaymentsDue,
  couponSchedule,
  daysBetween,
  foldHolderName,
  nextBondPayments,
  openBondPayments,
  paymentAmountAzn,
  recentPayments,
  recordableSeries,
  type DueSeries,
  type DueTrade,
  type RecordedPayment,
} from "@/lib/bondPaymentsDue";

// The bank's book as it stood on 12 December 2026 (names replaced): four
// monthly series, one outside holder who bought a single İB-26003 bond from
// the main holder. The expected lists below are what the database's own
// rules (record_bond_payment / bond_payment_reminders_due) return for it.
const BANK = "Bank Sahibi";
const GUEST = "Qonaq Sahib";

const series: DueSeries[] = [
  { id: "s1", name: "İB–26001", face_value_azn: 25, coupon_rate_pct: 20, coupon_period_months: 1, issue_date: "2026-07-14", maturity_date: "2026-12-14", status: "active" },
  { id: "s2", name: "İB-26002", face_value_azn: 25, coupon_rate_pct: 25, coupon_period_months: 1, issue_date: "2026-07-31", maturity_date: "2027-01-31", status: "active" },
  { id: "s3", name: "İB-26003", face_value_azn: 50, coupon_rate_pct: 20, coupon_period_months: 1, issue_date: "2026-08-29", maturity_date: "2027-02-28", status: "active" },
  { id: "s4", name: "İB-26004", face_value_azn: 50, coupon_rate_pct: 20, coupon_period_months: 1, issue_date: "2026-12-08", maturity_date: "2027-03-08", status: "active" },
];

const trade = (
  series_id: string,
  buyer_name: string,
  units: number,
  created_at: string,
  counterparty_kind: "p2p" | "primary" = "primary",
  seller_name: string = BANK,
): DueTrade => ({
  series_id,
  buyer_name,
  seller_name,
  units,
  counterparty_kind,
  created_at,
  settled_at: created_at,
});

const trades: DueTrade[] = [
  trade("s1", BANK, 5, "2026-07-14T08:55:24Z"),
  trade("s2", BANK, 4, "2026-08-01T16:24:30Z"),
  trade("s2", BANK, 4, "2026-08-04T09:47:18Z"),
  trade("s3", BANK, 4, "2026-08-29T10:01:53Z"),
  trade("s3", GUEST, 1, "2026-08-29T10:22:48Z", "p2p", BANK),
];

const paid = (series_id: string, ...dates: string[]): RecordedPayment[] =>
  dates.map((due_date) => ({ series_id, payment_kind: "coupon", due_date }));

const payments: RecordedPayment[] = [
  ...paid("s1", "2026-08-14", "2026-09-14", "2026-10-14", "2026-11-14"),
  ...paid("s2", "2026-08-31", "2026-09-30", "2026-10-31", "2026-11-30"),
  ...paid("s3", "2026-09-29", "2026-10-29", "2026-11-29"),
];

const book = { series, trades, payments, today: "2026-12-12" };

describe("month arithmetic (Postgres-compatible)", () => {
  it("clamps a day the target month lacks to its last day", () => {
    expect(addMonthsIso("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsIso("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonthsIso("2026-08-29", 6)).toBe("2027-02-28");
    expect(addMonthsIso("2026-07-31", 2)).toBe("2026-09-30");
    expect(addMonthsIso("2026-12-08", 3)).toBe("2027-03-08");
    expect(addMonthsIso("not a date", 1)).toBeNull();
  });

  it("builds the coupon dates the database accepts", () => {
    expect(couponSchedule(series[1])).toEqual([
      "2026-08-31",
      "2026-09-30",
      "2026-10-31",
      "2026-11-30",
      "2026-12-31",
      "2027-01-31",
    ]);
    // Quarterly over a year: four dates, the last on the maturity date.
    expect(
      couponSchedule({
        issue_date: "2026-03-15",
        maturity_date: "2027-03-15",
        coupon_period_months: 3,
      }),
    ).toEqual(["2026-06-15", "2026-09-15", "2026-12-15", "2027-03-15"]);
    expect(
      couponSchedule({
        issue_date: "2026-03-15",
        maturity_date: "2027-03-15",
        coupon_period_months: 0,
      }),
    ).toEqual([]);
  });
});

describe("dates", () => {
  it("reads a timestamp's calendar date in Baku (UTC+4)", () => {
    // 21:30 UTC is already the next day in Baku.
    expect(bakuDateOf("2026-12-11T21:30:00Z")).toBe("2026-12-12");
    expect(bakuDateOf("2026-12-11T19:59:59Z")).toBe("2026-12-11");
    expect(bakuDateOf("nonsense")).toBeNull();
    expect(bakuToday(new Date("2026-12-31T20:00:00Z"))).toBe("2027-01-01");
  });

  it("counts whole days, negative once past", () => {
    expect(daysBetween("2026-12-12", "2026-12-14")).toBe(2);
    expect(daysBetween("2026-12-12", "2026-12-12")).toBe(0);
    expect(daysBetween("2026-12-12", "2026-11-29")).toBe(-13);
    expect(daysBetween("2026-12-12", "bad")).toBeNull();
  });
});

describe("paymentAmountAzn (the database's rounding, to the qəpik)", () => {
  const s = (face: number, rate: number, period: number) => ({
    face_value_azn: face,
    coupon_rate_pct: rate,
    coupon_period_months: period,
  });

  it("matches the recorded coupons", () => {
    expect(paymentAmountAzn(s(25, 20, 1), "coupon", 5)).toBe(2.08);
    expect(paymentAmountAzn(s(25, 25, 1), "coupon", 8)).toBe(4.17);
    expect(paymentAmountAzn(s(50, 20, 1), "coupon", 3)).toBe(2.5);
    expect(paymentAmountAzn(s(50, 20, 1), "coupon", 1)).toBe(0.83);
  });

  it("rounds half-qəpik coupons the way Postgres numeric does", () => {
    // 1/12 is stored a hair under a twelfth, so an on-paper 0,125 lands on
    // 0,12 for a monthly coupon…
    expect(paymentAmountAzn(s(25, 6, 1), "coupon", 1)).toBe(0.12);
    expect(paymentAmountAzn(s(25, 18, 1), "coupon", 1)).toBe(0.37);
    // …but 2/12 is stored a hair over a sixth, and 3/12 is exact: both 0,13.
    expect(paymentAmountAzn(s(25, 3, 2), "coupon", 1)).toBe(0.13);
    expect(paymentAmountAzn(s(25, 2, 3), "coupon", 1)).toBe(0.13);
  });

  it("pays the face value at maturity", () => {
    expect(paymentAmountAzn(s(25, 20, 1), "principal", 5)).toBe(125);
    expect(paymentAmountAzn(s(50.5, 20, 1), "principal", 3)).toBe(151.5);
  });

  it("owes nothing for no bonds or a zero coupon", () => {
    expect(paymentAmountAzn(s(25, 20, 1), "coupon", 0)).toBe(0);
    expect(paymentAmountAzn(s(25, 0, 1), "coupon", 5)).toBe(0);
  });
});

describe("bondHolders", () => {
  it("nets p2p sales against purchases", () => {
    expect(bondHolders("s3", trades)).toEqual([
      { holder: BANK, units: 3 },
      { holder: GUEST, units: 1 },
    ]);
  });

  it("folds differently typed spellings of one holder together", () => {
    expect(foldHolderName("  İSMAYIL   Süleyman ")).toBe("ismayil süleyman");
    const mixed: DueTrade[] = [
      trade("x", "Aysel Quliyeva", 2, "2026-01-05T10:00:00Z"),
      trade("x", "AYSEL  QULIYEVA", 3, "2026-02-05T10:00:00Z"),
    ];
    // One holder, shown as typed on the most recent purchase.
    expect(bondHolders("x", mixed)).toEqual([
      { holder: "AYSEL  QULIYEVA", units: 5 },
    ]);
  });

  it("drops a holder who sold everything", () => {
    const soldOut: DueTrade[] = [
      trade("x", "Aysel", 2, "2026-01-05T10:00:00Z"),
      trade("x", "Murad", 2, "2026-01-09T10:00:00Z", "p2p", "aysel"),
    ];
    expect(bondHolders("x", soldOut)).toEqual([{ holder: "Murad", units: 2 }]);
  });
});

describe("what is due", () => {
  it("lists the payments inside the 7-day window, with who to pay", () => {
    expect(bondPaymentsDue(book)).toEqual([
      {
        seriesId: "s1",
        seriesName: "İB–26001",
        kind: "coupon",
        dueDate: "2026-12-14",
        daysLeft: 2,
        stage: "soon",
        holders: 1,
        totalAzn: 2.08,
        owed: [{ holder: BANK, units: 5, amountAzn: 2.08 }],
      },
      {
        seriesId: "s1",
        seriesName: "İB–26001",
        kind: "principal",
        dueDate: "2026-12-14",
        daysLeft: 2,
        stage: "soon",
        holders: 1,
        totalAzn: 125,
        owed: [{ holder: BANK, units: 5, amountAzn: 125 }],
      },
    ]);
  });

  it("matches the database's full open schedule", () => {
    const open = openBondPayments(book).map(
      (p) => `${p.dueDate} ${p.seriesName} ${p.kind} ${p.holders} ${p.totalAzn}`,
    );
    expect(open).toEqual([
      "2026-12-14 İB–26001 coupon 1 2.08",
      "2026-12-14 İB–26001 principal 1 125",
      "2026-12-29 İB-26003 coupon 2 3.33",
      "2026-12-31 İB-26002 coupon 1 4.17",
      "2027-01-29 İB-26003 coupon 2 3.33",
      "2027-01-31 İB-26002 coupon 1 4.17",
      "2027-01-31 İB-26002 principal 1 200",
      "2027-02-28 İB-26003 coupon 2 3.33",
      "2027-02-28 İB-26003 principal 2 200",
    ]);
    // İB-26004 has no settled buyer yet — it owes nobody anything.
    expect(openBondPayments(book).some((p) => p.seriesId === "s4")).toBe(false);
  });

  it("splits a payment between holders, biggest first", () => {
    const coupon = openBondPayments(book).find(
      (p) => p.seriesId === "s3" && p.kind === "coupon",
    );
    expect(coupon?.owed).toEqual([
      { holder: BANK, units: 3, amountAzn: 2.5 },
      { holder: GUEST, units: 1, amountAzn: 0.83 },
    ]);
  });

  it("names the next payment of each series beyond the window", () => {
    expect(
      nextBondPayments(book).map((p) => `${p.dueDate} ${p.seriesName} ${p.kind}`),
    ).toEqual(["2026-12-29 İB-26003 coupon", "2026-12-31 İB-26002 coupon"]);
    // On its last date a series owes coupon and nominal together.
    expect(
      nextBondPayments({ ...book, today: "2027-01-01" })
        .filter((p) => p.seriesId === "s2")
        .map((p) => p.kind),
    ).toEqual(["coupon", "principal"]);
  });

  it("moves through the stages as the date passes", () => {
    const stageOn = (today: string) =>
      bondPaymentsDue({ ...book, today }).find(
        (p) => p.seriesId === "s1" && p.kind === "coupon",
      );
    expect(stageOn("2026-12-06")).toBeUndefined(); // 8 days out: not yet
    expect(stageOn("2026-12-07")).toMatchObject({ stage: "soon", daysLeft: 7 });
    expect(stageOn("2026-12-14")).toMatchObject({ stage: "today", daysLeft: 0 });
    expect(stageOn("2026-12-20")).toMatchObject({ stage: "late", daysLeft: -6 });
  });

  it("treats a recorded date as done, whoever was paid", () => {
    const afterCoupon = bondPaymentsDue({
      ...book,
      payments: [...payments, ...paid("s1", "2026-12-14")],
    });
    expect(afterCoupon.map((p) => p.kind)).toEqual(["principal"]);
  });

  it("keeps a coupon left unrecorded past maturity, drops the nominal", () => {
    const matured = series.map((s) =>
      s.id === "s1" ? { ...s, status: "matured" as const } : s,
    );
    const due = bondPaymentsDue({ ...book, series: matured, today: "2026-12-20" });
    expect(due.map((p) => `${p.seriesName} ${p.kind} ${p.stage}`)).toEqual([
      "İB–26001 coupon late",
    ]);
  });

  it("ignores cancelled series and dates before the first holder", () => {
    const cancelled = series.map((s) =>
      s.id === "s1" ? { ...s, status: "cancelled" as const } : s,
    );
    expect(bondPaymentsDue({ ...book, series: cancelled })).toEqual([]);

    // Issued in March, first bought in May: the April coupon owes nothing.
    const late: DueSeries = {
      id: "l",
      name: "İB-LATE",
      face_value_azn: 100,
      coupon_rate_pct: 12,
      coupon_period_months: 1,
      issue_date: "2026-03-10",
      maturity_date: "2026-09-10",
      status: "active",
    };
    const open = openBondPayments({
      series: [late],
      trades: [trade("l", "Aysel", 2, "2026-05-02T09:00:00Z")],
      payments: [],
      today: "2026-05-03",
    });
    expect(open[0]).toMatchObject({ dueDate: "2026-05-10", totalAzn: 2 });
  });
});

describe("the card's side lists", () => {
  it("gives every live series its calendar and what is already recorded", () => {
    const matured = series.map((s) =>
      s.id === "s1" ? { ...s, status: "matured" as const } : s,
    );
    const cancelled = matured.map((s) =>
      s.id === "s4" ? { ...s, status: "cancelled" as const } : s,
    );
    const list = recordableSeries(cancelled, payments);

    // The cancelled series is gone; the matured one stays (a last coupon
    // may still need recording) and says its nominal is done.
    expect(list.map((s) => `${s.name} ${s.status}`)).toEqual([
      "İB–26001 matured",
      "İB-26002 active",
      "İB-26003 active",
    ]);
    expect(list[0]).toMatchObject({
      maturityDate: "2026-12-14",
      schedule: [
        "2026-08-14",
        "2026-09-14",
        "2026-10-14",
        "2026-11-14",
        "2026-12-14",
      ],
      recordedCoupons: ["2026-08-14", "2026-09-14", "2026-10-14", "2026-11-14"],
    });
    // A principal row never counts as a recorded coupon date.
    const withPrincipal = recordableSeries(series, [
      ...payments,
      { series_id: "s1", payment_kind: "principal", due_date: "2026-12-14" },
    ]);
    expect(withPrincipal[0].recordedCoupons).not.toContain("2026-12-14");
  });

  it("lists the latest records first, one line per date, holders added up", () => {
    const row = (
      series_id: string,
      due_date: string,
      amount_azn: number,
      paid_at: string,
      payment_kind: "coupon" | "principal" = "coupon",
    ) => ({ series_id, payment_kind, due_date, amount_azn, paid_at });

    const recent = recentPayments(series, [
      row("s3", "2026-11-29", 2.5, "2026-11-29T07:00:00Z"),
      row("s3", "2026-11-29", 0.83, "2026-11-29T07:00:00Z"),
      row("s2", "2026-11-30", 4.17, "2026-11-30T08:00:00Z"),
      // An October coupon that was only recorded in December.
      row("s1", "2026-10-14", 2.08, "2026-12-01T09:00:00Z"),
      row("gone", "2026-09-01", 1, "2026-09-01T09:00:00Z"),
    ]);

    expect(recent).toEqual([
      { seriesName: "İB–26001", kind: "coupon", dueDate: "2026-10-14", holders: 1, totalAzn: 2.08 },
      { seriesName: "İB-26002", kind: "coupon", dueDate: "2026-11-30", holders: 1, totalAzn: 4.17 },
      { seriesName: "İB-26003", kind: "coupon", dueDate: "2026-11-29", holders: 2, totalAzn: 3.33 },
      { seriesName: "—", kind: "coupon", dueDate: "2026-09-01", holders: 1, totalAzn: 1 },
    ]);
    expect(recentPayments(series, [], 6)).toEqual([]);
    expect(
      recentPayments(
        series,
        [
          row("s1", "2026-08-14", 2.08, "2026-08-14T07:00:00Z"),
          row("s1", "2026-09-14", 2.08, "2026-09-14T07:00:00Z"),
          row("s1", "2026-10-14", 2.08, "2026-10-14T07:00:00Z"),
        ],
        2,
      ).map((r) => r.dueDate),
    ).toEqual(["2026-10-14", "2026-09-14"]);
  });
});
