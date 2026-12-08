import { describe, expect, it } from "vitest";
import { isRmLowStock } from "./low-stock-rule";

describe("isRmLowStock", () => {
  it("is true when available is below the minimum", () => {
    expect(isRmLowStock(10, 50)).toBe(true);
  });

  it("is false when available equals the minimum", () => {
    expect(isRmLowStock(50, 50)).toBe(false);
  });

  it("is false when available is above the minimum", () => {
    expect(isRmLowStock(51, 50)).toBe(false);
  });

  it("is false when min_stock_kg is null, regardless of available", () => {
    expect(isRmLowStock(0, null)).toBe(false);
  });

  it("is the single rule both getLowStockWarnings and the inline /raw-materials/stock highlight use", () => {
    // Any material-specific threshold (not a hardcoded 50) must agree between
    // the dashboard LowStockCard and the inline table -- both call this function.
    expect(isRmLowStock(99, 100)).toBe(true);
    expect(isRmLowStock(100, 100)).toBe(false);
  });
});
