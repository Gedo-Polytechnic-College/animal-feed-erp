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

const WHOLE_BAG_EPSILON = 1e-6;

/** Whether a bags figure is (within floating-point noise) a whole number -- a sealed bag can't be split. */
export function isWholeBags(bags: number): boolean {
  return Math.abs(bags - Math.round(bags)) < WHOLE_BAG_EPSILON;
}

/**
 * The whole-bag choices either side of a non-whole bags figure, each
 * with its exact kg equivalent -- e.g. 10.74 bags -> [10 bags (500 kg),
 * 11 bags (550 kg)] at a 50 kg pack. Zero bags is never offered (not a
 * usable quantity for a sale/order/transfer), so a figure under 1 bag
 * (e.g. 0.3) offers only the single ceiling option.
 */
export function wholeBagQuickPicks(bags: number, bagWeightKg: number): { bags: number; kg: number }[] {
  const floor = Math.floor(bags);
  const ceil = Math.ceil(bags);
  const candidates = floor === ceil ? [floor] : [floor, ceil];
  return candidates.filter((b) => b > 0).map((b) => ({ bags: b, kg: b * bagWeightKg }));
}
