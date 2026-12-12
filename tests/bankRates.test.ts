import { describe, expect, it } from "vitest";
import {
  computeRates,
  DEFAULT_RATE_BOUNDS,
  DEFAULT_RATE_CURVE,
  groupTerms,
  ladderFromTerms,
  liquidityPct,
  policyFromBody,
  policyFromRow,
  policyToPayload,
  termGroupLabel,
  validatePolicy,
  type ProductPolicy,
  type RatePolicy,
} from "@/lib/bankRates";

// The hand-set tables automatic mode starts from, and the default bounds:
// credit 9–18 %, deposit 11–16 %.
const CREDIT_RATES = [9, 9, 9, 10, 10, 10, 11, 11, 12, 12, 12, 13];
const creditTerms = CREDIT_RATES.map((annualRatePct, i) => ({
  termMonths: i + 1,
  annualRatePct,
}));
const depositTerms = [
  { termMonths: 3, annualRatePct: 12 },
  { termMonths: 6, annualRatePct: 13 },
  { termMonths: 9, annualRatePct: 14 },
  { termMonths: 12, annualRatePct: 15 },
];

const credit: ProductPolicy = {
  ...DEFAULT_RATE_BOUNDS.credit,
  ladder: ladderFromTerms(creditTerms),
};
const deposit: ProductPolicy = {
  ...DEFAULT_RATE_BOUNDS.deposit,
  ladder: ladderFromTerms(depositTerms),
};
const policy: RatePolicy = { auto: true, ...DEFAULT_RATE_CURVE, credit, deposit };

const rates = (terms: { annualRatePct: number }[] | null) =>
  (terms ?? []).map((t) => t.annualRatePct);

describe("liquidityPct", () => {
  it("is the free share of the funding, two decimals, half up", () => {
    // An invented snapshot: 560,25 ₼ free of 3.150,50 ₼ → 17,7829… %.
    expect(liquidityPct(2750.5, 400, 2590.25)).toBe(17.78);
    expect(liquidityPct(1000, 0, 0)).toBe(100);
    expect(liquidityPct(1000, 0, 500)).toBe(50);
    // 1/3 → 33.333… → 33.33; 2/3 → 66.666… → 66.67
    expect(liquidityPct(300, 0, 200)).toBe(33.33);
    expect(liquidityPct(300, 0, 100)).toBe(66.67);
    // exactly half a hundredth rounds up: 1/8000 = 0.0125 % → 0.01 %,
    // 3/8000 = 0.0375 % → 0.04 %
    expect(liquidityPct(80, 0, 79.99)).toBe(0.01);
    expect(liquidityPct(80, 0, 79.97)).toBe(0.04);
  });

  it("reads nothing-to-lend as zero", () => {
    expect(liquidityPct(0, 0, 0)).toBe(0);
    expect(liquidityPct(0, 0, 100)).toBe(0);
    expect(liquidityPct(1000, 500, 1500)).toBe(0);
    expect(liquidityPct(1000, 0, 4000)).toBe(0);
  });

  it("counts bond funding as money to lend from", () => {
    expect(liquidityPct(500, 500, 250)).toBe(75);
  });
});

describe("ladderFromTerms", () => {
  it("reads each term's premium off the table's lowest rate", () => {
    expect(credit.ladder.map((r) => r.premiumPct)).toEqual([
      0, 0, 0, 1, 1, 1, 2, 2, 3, 3, 3, 4,
    ]);
    expect(deposit.ladder).toEqual([
      { termMonths: 3, premiumPct: 0 },
      { termMonths: 6, premiumPct: 1 },
      { termMonths: 9, premiumPct: 2 },
      { termMonths: 12, premiumPct: 3 },
    ]);
  });

  it("keeps fractional rates exact and sorts by term", () => {
    expect(
      ladderFromTerms([
        { termMonths: 12, annualRatePct: 15.75 },
        { termMonths: 3, annualRatePct: 12.1 },
      ]),
    ).toEqual([
      { termMonths: 3, premiumPct: 0 },
      { termMonths: 12, premiumPct: 3.65 },
    ]);
    expect(ladderFromTerms([])).toEqual([]);
  });
});

describe("computeRates", () => {
  it("gives the lowest ladder at plenty of liquidity", () => {
    for (const liq of [60, 75, 100]) {
      expect(rates(computeRates(liq, credit, policy))).toEqual(CREDIT_RATES);
      expect(rates(computeRates(liq, deposit, policy))).toEqual([11, 12, 13, 14]);
    }
  });

  it("gives the highest ladder with no liquidity", () => {
    expect(rates(computeRates(0, credit, policy))).toEqual([
      14, 14, 14, 15, 15, 15, 16, 16, 17, 17, 17, 18,
    ]);
    expect(rates(computeRates(0, deposit, policy))).toEqual([13, 14, 15, 16]);
    // below the range is clamped, not extrapolated
    expect(rates(computeRates(-20, deposit, policy))).toEqual([13, 14, 15, 16]);
  });

  it("prices a mid-range liquidity to the nearest step", () => {
    // liquidity 22 % → scarcity = (60 − 22) / 60 = 0,6333
    // credit:  5 × 0,6333 = 3,17 → 3,0 (down) → base 12
    // deposit: 2 × 0,6333 = 1,27 → 1,5 (up)   → base 12,5
    expect(rates(computeRates(22, credit, policy))).toEqual([
      12, 12, 12, 13, 13, 13, 14, 14, 15, 15, 15, 16,
    ]);
    expect(rates(computeRates(22, deposit, policy))).toEqual([
      12.5, 13.5, 14.5, 15.5,
    ]);
  });

  it("never leaves the bounds and never falls as liquidity falls", () => {
    for (const step of [0.25, 0.5, 1]) {
      const curve = { ...policy, stepPct: step };
      let prevCredit = -Infinity;
      let prevDeposit = -Infinity;
      for (let liq = 100; liq >= 0; liq -= 0.37) {
        const c = rates(computeRates(liq, credit, curve));
        const d = rates(computeRates(liq, deposit, curve));
        expect(Math.min(...c)).toBeGreaterThanOrEqual(9);
        expect(Math.max(...c)).toBeLessThanOrEqual(18);
        expect(Math.min(...d)).toBeGreaterThanOrEqual(11);
        expect(Math.max(...d)).toBeLessThanOrEqual(16);
        expect(c[0]).toBeGreaterThanOrEqual(prevCredit);
        expect(d[0]).toBeGreaterThanOrEqual(prevDeposit);
        prevCredit = c[0];
        prevDeposit = d[0];
        // every rate is base + its premium, on the step grid
        expect(((c[0] - 9) / step) % 1).toBe(0);
        expect(c[11] - c[0]).toBe(4);
        expect(d[3] - d[0]).toBe(3);
      }
    }
  });

  it("rounds an exact half step up", () => {
    // range 2 points, step 1: half way (liquidity 45 of 60..0 → scarcity
    // 0,25 → 0,5 point) rounds up to 1.
    const curve = { ...policy, stepPct: 1 };
    expect(rates(computeRates(45, deposit, curve))).toEqual([12, 13, 14, 15]);
    expect(rates(computeRates(45.01, deposit, curve))).toEqual([11, 12, 13, 14]);
    // scarcity 0,75 → 1,5 points → 2
    expect(rates(computeRates(15, deposit, curve))).toEqual([13, 14, 15, 16]);
    expect(rates(computeRates(15.01, deposit, curve))).toEqual([12, 13, 14, 15]);
  });

  it("reaches the top exactly even when the range is not a whole step", () => {
    const odd: ProductPolicy = {
      minPct: 9,
      maxPct: 18,
      ladder: [
        { termMonths: 1, premiumPct: 0 },
        { termMonths: 12, premiumPct: 4.3 },
      ],
    };
    // range 4,7: at zero liquidity the long term must be exactly 18
    expect(rates(computeRates(0, odd, policy))).toEqual([13.7, 18]);
    // just above zero the rounded shift may not pass the range
    expect(rates(computeRates(0.5, odd, policy))).toEqual([13.5, 17.8]);
    expect(rates(computeRates(60, odd, policy))).toEqual([9, 13.3]);
  });

  it("follows a custom liquidity range", () => {
    const curve = { ...policy, fullLiquidityPct: 100, emptyLiquidityPct: 20 };
    expect(rates(computeRates(20, deposit, curve))).toEqual([13, 14, 15, 16]);
    expect(rates(computeRates(10, deposit, curve))).toEqual([13, 14, 15, 16]);
    expect(rates(computeRates(60, deposit, curve))).toEqual([12, 13, 14, 15]);
    expect(rates(computeRates(100, deposit, curve))).toEqual([11, 12, 13, 14]);
  });

  it("returns the terms sorted, whatever order the ladder came in", () => {
    const shuffled: ProductPolicy = {
      ...deposit,
      ladder: [...deposit.ladder].reverse(),
    };
    expect(computeRates(100, shuffled, policy)).toEqual([
      { termMonths: 3, annualRatePct: 11 },
      { termMonths: 6, annualRatePct: 12 },
      { termMonths: 9, annualRatePct: 13 },
      { termMonths: 12, annualRatePct: 14 },
    ]);
  });

  it("refuses what cannot be priced", () => {
    expect(computeRates(50, { ...deposit, ladder: [] }, policy)).toBeNull();
    expect(computeRates(50, { ...deposit, minPct: 17 }, policy)).toBeNull();
    // premiums wider than the bounds
    expect(
      computeRates(50, { ...deposit, maxPct: 13 }, policy),
    ).toBeNull();
    expect(
      computeRates(50, deposit, { ...policy, fullLiquidityPct: 0 }),
    ).toBeNull();
    expect(computeRates(50, deposit, { ...policy, stepPct: 0 })).toBeNull();
  });
});

describe("groupTerms", () => {
  it("folds consecutive months at one rate", () => {
    expect(groupTerms(creditTerms).map((g) => [termGroupLabel(g), g.ratePct])).toEqual([
      ["1–3 ay", 9],
      ["4–6 ay", 10],
      ["7–8 ay", 11],
      ["9–11 ay", 12],
      ["12 ay", 13],
    ]);
  });

  it("does not fold across months that are not on offer", () => {
    expect(
      groupTerms([
        { termMonths: 6, annualRatePct: 12 },
        { termMonths: 3, annualRatePct: 12 },
        { termMonths: 4, annualRatePct: 12 },
      ]).map(termGroupLabel),
    ).toEqual(["3–4 ay", "6 ay"]);
    expect(groupTerms(depositTerms)).toHaveLength(4);
    expect(groupTerms([])).toEqual([]);
  });
});

describe("validatePolicy", () => {
  it("accepts the starting policy", () => {
    expect(validatePolicy(policy)).toBeNull();
  });

  it("names what is wrong", () => {
    expect(validatePolicy({ ...policy, emptyLiquidityPct: 60 })).toMatch(/Likvidlik aralığı/);
    expect(validatePolicy({ ...policy, fullLiquidityPct: 101 })).toMatch(/Likvidlik aralığı/);
    expect(validatePolicy({ ...policy, stepPct: 0.3 })).toMatch(/Addım/);
    expect(
      validatePolicy({ ...policy, credit: { ...credit, minPct: 19 } }),
    ).toMatch(/^Kredit: faiz həddi/);
    expect(
      validatePolicy({ ...policy, deposit: { ...deposit, ladder: [] } }),
    ).toMatch(/^Depozit: ən azı bir müddət/);
    expect(
      validatePolicy({
        ...policy,
        deposit: {
          ...deposit,
          ladder: [...deposit.ladder, { termMonths: 6, premiumPct: 2 }],
        },
      }),
    ).toMatch(/eyni müddət \(6 ay\)/);
    expect(
      validatePolicy({
        ...policy,
        deposit: { ...deposit, ladder: [{ termMonths: 0, premiumPct: 0 }] },
      }),
    ).toMatch(/müddət 1–120 ay/);
    expect(
      validatePolicy({
        ...policy,
        deposit: { ...deposit, ladder: [{ termMonths: 6, premiumPct: -1 }] },
      }),
    ).toMatch(/Depozit, 6 ay: əlavə/);
  });

  it("refuses premiums that do not fit between the bounds", () => {
    // deposit bounds are 5 points apart
    const wide = {
      ...policy,
      deposit: {
        ...deposit,
        ladder: [
          { termMonths: 3, premiumPct: 0 },
          { termMonths: 12, premiumPct: 5.5 },
        ],
      },
    };
    expect(validatePolicy(wide)).toBe(
      "Depozit: ən böyük müddət əlavəsi (5,5) hədlər arasındakı fərqdən (5) çoxdur.",
    );
    wide.deposit.ladder[1].premiumPct = 5;
    expect(validatePolicy(wide)).toBeNull();
  });
});

describe("policy JSON", () => {
  it("round-trips through the database shape", () => {
    const payload = policyToPayload(policy);
    expect(payload.credit_min_pct).toBe(9);
    expect(payload.deposit_ladder).toEqual([
      { term_months: 3, premium_pct: 0 },
      { term_months: 6, premium_pct: 1 },
      { term_months: 9, premium_pct: 2 },
      { term_months: 12, premium_pct: 3 },
    ]);
    expect(policyFromRow(payload)).toEqual(policy);
  });

  it("reads numerics that arrive as strings", () => {
    const row = {
      ...policyToPayload(policy),
      full_liquidity_pct: "60.00",
      step_pct: "0.50",
      auto: false,
    };
    const parsed = policyFromRow(row);
    expect(parsed?.fullLiquidityPct).toBe(60);
    expect(parsed?.stepPct).toBe(0.5);
    expect(parsed?.auto).toBe(false);
  });

  it("answers null for a malformed row or body", () => {
    expect(policyFromRow(null)).toBeNull();
    expect(policyFromRow({ ...policyToPayload(policy), credit_ladder: "x" })).toBeNull();
    expect(policyFromRow({ ...policyToPayload(policy), step_pct: null })).toBeNull();
    expect(policyFromBody({})).toBeNull();
    expect(policyFromBody({ ...policy, credit: { minPct: 9 } })).toBeNull();
    expect(policyFromBody(policy)).toEqual(policy);
  });
});
