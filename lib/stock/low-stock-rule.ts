/**
 * Shared threshold rule for a raw material's low-stock warning: used by
 * both the dashboard LowStockCard (via getLowStockWarnings in
 * lib/stock/low-stock.ts) and the inline highlight on
 * /raw-materials/stock, so the two can never disagree. No "server-only"
 * import here -- this file is also used from a client component.
 * Null min_stock_kg means no warning is set for that material.
 */
export function isRmLowStock(availableKg: number, minStockKg: number | null): boolean {
  return minStockKg != null && availableKg < minStockKg;
}
