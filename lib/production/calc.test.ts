import { describe, expect, it } from "vitest";
import { expectedKg, variancePercent, isOutOfVariance, bagsExpectedFromActualKg } from "./calc";

describe("expectedKg", () => {
  it("is bags planned x 50 x inclusion %", () => {
    expect(expectedKg(100, 51)).toBeCloseTo(2550, 5);
  });
});

describe("variancePercent / isOutOfVariance (Q14)", () => {
  it("is 0% when actual matches the formula guide exactly", () => {
    expect(variancePercent(2550, 2550)).toBe(0);
    expect(isOutOfVariance(2550, 2550, 2)).toBe(false);
  });

  it("is not out of variance at exactly the 2% limit", () => {
    const expected = 2550;
    const actual = expected * 1.02;
    expect(variancePercent(actual, expected)).toBeCloseTo(2, 5);
    expect(isOutOfVariance(actual, expected, 2)).toBe(false);
  });

  it("is out of variance just over the 2% limit", () => {
    const expected = 2550;
    const actual = expected * 1.021;
    expect(isOutOfVariance(actual, expected, 2)).toBe(true);
  });

  it("never divides by zero when the formula guide is 0 kg", () => {
    expect(variancePercent(5, 0)).toBe(0);
    expect(isOutOfVariance(5, 0, 2)).toBe(false);
  });
});

describe("bagsExpectedFromActualKg (Q15)", () => {
  it("is total actual kg used divided by 50", () => {
    expect(bagsExpectedFromActualKg(5000)).toBe(100);
    expect(bagsExpectedFromActualKg(4975)).toBe(99.5);
  });
});
