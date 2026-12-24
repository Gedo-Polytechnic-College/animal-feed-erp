import { describe, expect, it } from "vitest";
import { baseUnitForItemType, convertQuantity, formatQuantityNumber, isWholeBags, otherUnit } from "./quantity";

describe("convertQuantity", () => {
  it("passes kg through unchanged and derives bags", () => {
    const { kg, bags } = convertQuantity(15, "kg", 50);
    expect(kg).toBe(15);
    expect(bags).toBeCloseTo(0.3, 10);
  });

  it("passes bags through unchanged and derives kg", () => {
    const { kg, bags } = convertQuantity(0.3, "bags", 50);
    expect(bags).toBe(0.3);
    expect(kg).toBeCloseTo(15, 10);
  });

  it("supports a non-default bag weight", () => {
    const { kg, bags } = convertQuantity(2, "bags", 25);
    expect(kg).toBe(50);
    expect(bags).toBe(2);
  });

  it("round-trips kg -> bags -> kg at the same bag weight", () => {
    const { bags } = convertQuantity(237, "kg", 100);
    const { kg } = convertQuantity(bags, "bags", 100);
    expect(kg).toBeCloseTo(237, 10);
  });
});

describe("baseUnitForItemType", () => {
  it("is kg for raw_material", () => {
    expect(baseUnitForItemType("raw_material")).toBe("kg");
  });

  it("is bags for finished_goods", () => {
    expect(baseUnitForItemType("finished_goods")).toBe("bags");
  });
});

describe("otherUnit", () => {
  it("flips kg to bags and back", () => {
    expect(otherUnit("kg")).toBe("bags");
    expect(otherUnit("bags")).toBe("kg");
  });
});

describe("formatQuantityNumber", () => {
  it("shows up to 3 fraction digits, no trailing zeros", () => {
    expect(formatQuantityNumber(0.3)).toBe("0.3");
    expect(formatQuantityNumber(15)).toBe("15");
    expect(formatQuantityNumber(0.30005)).toBe("0.3");
  });

  it("rounds at the 3rd decimal, not truncates", () => {
    expect(formatQuantityNumber(0.3006)).toBe("0.301");
  });
});

describe("isWholeBags", () => {
  it("is true for an exact whole number", () => {
    expect(isWholeBags(11)).toBe(true);
    expect(isWholeBags(0)).toBe(true);
  });

  it("is true within floating-point noise of a whole number", () => {
    expect(isWholeBags(10.000000001)).toBe(true);
  });

  it("is false for a real fraction", () => {
    expect(isWholeBags(10.74)).toBe(false);
    expect(isWholeBags(0.3)).toBe(false);
  });
});
