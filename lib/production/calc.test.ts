import { describe, expect, it } from "vitest";
import {
  expectedKg,
  variancePercent,
  isOutOfVariance,
  bagsExpectedFromActualKg,
  outputKg,
  lossKg,
  lossPercent,
  isOverNormalLoss,
} from "./calc";

describe("expectedKg", () => {
  it("is bags planned x bag weight x inclusion %", () => {
    expect(expectedKg(100, 51, 50)).toBeCloseTo(2550, 5);
  });

  it("uses the given bag weight, not a hardcoded 50", () => {
    expect(expectedKg(100, 51, 100)).toBeCloseTo(5100, 5);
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
  it("is total actual kg used divided by the bag weight", () => {
    expect(bagsExpectedFromActualKg(5000, 50)).toBe(100);
    expect(bagsExpectedFromActualKg(4975, 50)).toBe(99.5);
  });

  it("uses the given bag weight, not a hardcoded 50", () => {
    expect(bagsExpectedFromActualKg(5000, 100)).toBe(50);
  });
});

describe("outputKg / lossKg / lossPercent / isOverNormalLoss (Phase 7A item 2)", () => {
  it("output kg is bags produced x bag weight plus leftover", () => {
    expect(outputKg(98, 50, 15)).toBe(4915);
  });

  it("loss kg is input kg minus output kg", () => {
    expect(lossKg(5000, 4915)).toBe(85);
  });

  it("loss percent is loss kg over total actual kg in", () => {
    expect(lossPercent(85, 5000)).toBeCloseTo(1.7, 5);
  });

  it("never divides by zero when total actual kg in is 0", () => {
    expect(lossPercent(0, 0)).toBe(0);
  });

  it("is over the normal-loss limit only strictly above it", () => {
    expect(isOverNormalLoss(2, 2)).toBe(false);
    expect(isOverNormalLoss(2.01, 2)).toBe(true);
  });

  it("can be negative (measurement slack), and is not clamped", () => {
    expect(lossKg(5000, 5010)).toBe(-10);
  });
});
