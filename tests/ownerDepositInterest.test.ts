import { describe, expect, it } from "vitest";
import { azTitleCase } from "@/lib/bank";
import { earnsDailyInterest } from "@/lib/bankFounder";

const OWNER = "İSMAYIL SÜLEYMAN";
const onDemand = { termMonths: null, annualRatePct: null };

describe("earnsDailyInterest", () => {
  it("is never true for the owner, whatever the spelling or an explicit 0%", () => {
    for (const name of [OWNER, azTitleCase(OWNER), ` ${OWNER} `])
      for (const annualRatePct of [null, 0])
        expect(earnsDailyInterest({ name, termMonths: null, annualRatePct }, OWNER)).toBe(false);
  });

  it("stays as it was for everyone else", () => {
    const other = { ...onDemand, name: "NÜMUNƏ MÜŞTƏRİ" };
    expect(earnsDailyInterest(other, OWNER)).toBe(true);
    expect(earnsDailyInterest({ ...other, annualRatePct: 0 }, OWNER)).toBe(true);
    expect(earnsDailyInterest({ ...other, annualRatePct: 12 }, OWNER)).toBe(false);
    expect(earnsDailyInterest({ ...other, termMonths: 6 }, OWNER)).toBe(false);
  });
});
