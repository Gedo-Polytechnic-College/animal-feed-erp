import { describe, expect, it } from "vitest";
import { computeWeightedNutrientTotals, nutrientTargetStatus } from "./nutrition-calc";

describe("computeWeightedNutrientTotals", () => {
  it("weights each ingredient's nutrient value by its inclusion %", () => {
    const lines = [
      { raw_material_id: "a", inclusion_percent: 60 },
      { raw_material_id: "b", inclusion_percent: 40 },
    ];
    const ingredientNutrients = [
      { raw_material_id: "a", nutrient_code: "cp_percent", value: 20 },
      { raw_material_id: "b", nutrient_code: "cp_percent", value: 10 },
    ];
    const totals = computeWeightedNutrientTotals(lines, ["cp_percent"], ingredientNutrients);
    expect(totals.cp_percent).toBeCloseTo(0.6 * 20 + 0.4 * 10, 4);
  });

  it("is null (unknown), never a guessed 0, when any ingredient is missing that nutrient's value", () => {
    const lines = [
      { raw_material_id: "a", inclusion_percent: 60 },
      { raw_material_id: "b", inclusion_percent: 40 },
    ];
    const ingredientNutrients = [{ raw_material_id: "a", nutrient_code: "cp_percent", value: 20 }];
    const totals = computeWeightedNutrientTotals(lines, ["cp_percent"], ingredientNutrients);
    expect(totals.cp_percent).toBeNull();
  });

  it("computes one total per requested nutrient code independently", () => {
    const lines = [{ raw_material_id: "a", inclusion_percent: 100 }];
    const ingredientNutrients = [
      { raw_material_id: "a", nutrient_code: "cp_percent", value: 20 },
      { raw_material_id: "a", nutrient_code: "ca_percent", value: 1.5 },
    ];
    const totals = computeWeightedNutrientTotals(lines, ["cp_percent", "ca_percent", "p_percent"], ingredientNutrients);
    expect(totals.cp_percent).toBeCloseTo(20, 4);
    expect(totals.ca_percent).toBeCloseTo(1.5, 4);
    expect(totals.p_percent).toBeNull();
  });
});

describe("nutrientTargetStatus", () => {
  it("is unknown when the total itself is unknown", () => {
    expect(nutrientTargetStatus(null, 10, 20)).toBe("unknown");
  });

  it("is unknown when no target range is set for this nutrient", () => {
    expect(nutrientTargetStatus(15, null, null)).toBe("unknown");
  });

  it("is below_min when under a floor", () => {
    expect(nutrientTargetStatus(5, 10, 20)).toBe("below_min");
  });

  it("is above_max when over a ceiling", () => {
    expect(nutrientTargetStatus(25, 10, 20)).toBe("above_max");
  });

  it("is ok when inside the range, including at either boundary", () => {
    expect(nutrientTargetStatus(15, 10, 20)).toBe("ok");
    expect(nutrientTargetStatus(10, 10, 20)).toBe("ok");
    expect(nutrientTargetStatus(20, 10, 20)).toBe("ok");
  });

  it("supports a floor with no ceiling, and a ceiling with no floor", () => {
    expect(nutrientTargetStatus(100, 10, null)).toBe("ok");
    expect(nutrientTargetStatus(5, 10, null)).toBe("below_min");
    expect(nutrientTargetStatus(5, null, 20)).toBe("ok");
    expect(nutrientTargetStatus(25, null, 20)).toBe("above_max");
  });
});
