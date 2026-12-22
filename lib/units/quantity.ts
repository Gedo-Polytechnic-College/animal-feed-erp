import type { QuantityUnit, StockAdjustmentItemType } from "@/lib/supabase/types";

/**
 * Pure kg<->bags conversion, shared by the Wastage and Stock
 * Adjustment unit selectors (client-side preview only -- the
 * authoritative conversion happens server-side, in request_wastage/
 * request_stock_adjustment, using the same bag weight).
 */
export function convertQuantity(
  quantity: number,
  fromUnit: QuantityUnit,
  bagWeightKg: number,
): { kg: number; bags: number } {
  const kg = fromUnit === "kg" ? quantity : quantity * bagWeightKg;
  const bags = fromUnit === "bags" ? quantity : quantity / bagWeightKg;
  return { kg, bags };
}

/** raw_material is always stored/compared in kg, finished_goods in bags. */
export function baseUnitForItemType(itemType: StockAdjustmentItemType): QuantityUnit {
  return itemType === "raw_material" ? "kg" : "bags";
}

export function otherUnit(unit: QuantityUnit): QuantityUnit {
  return unit === "kg" ? "bags" : "kg";
}

export function formatQuantityNumber(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 3 });
}
