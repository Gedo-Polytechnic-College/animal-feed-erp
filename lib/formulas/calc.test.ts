import { describe, expect, it } from "vitest";
import { sumInclusionPercent, isFormulaTotalValid } from "./calc";

describe("sumInclusionPercent / isFormulaTotalValid", () => {
  it("accepts a total of exactly 100", () => {
    const lines = [{ inclusion_percent: 60 }, { inclusion_percent: 40 }];
    expect(sumInclusionPercent(lines)).toBe(100);
    expect(isFormulaTotalValid(lines)).toBe(true);
  });

  it("rejects 98% (F-06.2: approval blocked)", () => {
    const lines = [{ inclusion_percent: 58 }, { inclusion_percent: 40 }];
    expect(isFormulaTotalValid(lines)).toBe(false);
  });

  it("rejects 100.5%", () => {
    const lines = [{ inclusion_percent: 60.5 }, { inclusion_percent: 40 }];
    expect(isFormulaTotalValid(lines)).toBe(false);
  });

  it("sums many fractional lines without floating-point drift (the imported Lukkuu Guddattootaa formula)", () => {
    const lines = [
      { inclusion_percent: 57 },
      { inclusion_percent: 12 },
      { inclusion_percent: 18 },
      { inclusion_percent: 9.4 },
      { inclusion_percent: 1.8 },
      { inclusion_percent: 0.5 },
      { inclusion_percent: 0.3 },
      { inclusion_percent: 0.1 },
      { inclusion_percent: 0.4 },
      { inclusion_percent: 0.5 },
    ];
    expect(isFormulaTotalValid(lines)).toBe(true);
  });
});
