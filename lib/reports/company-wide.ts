/**
 * Pure aggregation for Company-Wide Reports (/main-management/reports,
 * MM-19 to MM-23 -- docs/proposals/company-wide-reports.md). Every
 * function here takes already-fetched, already-period-filtered rows and
 * returns totals plus (where the underlying number is a genuine period
 * flow, not a point-in-time balance) its change versus the immediately
 * preceding period of the same length. No Supabase client, no
 * `server-only` import -- the page does the fetching; this module is
 * deliberately framework-free so it's directly unit-testable.
 *
 * Balances (payables outstanding, commission owed, customer receivables,
 * raw-material/finished-goods stock value) get a real previous-period
 * comparison too -- not by diffing a live snapshot against itself, but by
 * calling the same point-in-time `..._as_of(date)` functions that back the
 * Balance Sheet (0120/0140) once for the last day of the current period and
 * once for the last day of the previous one. The one genuinely
 * non-comparable number left is the low-stock count: `rm_stock_summary` /
 * `fg_stock_summary` have no historical equivalent, so that's current-value
 * only -- see the "Known limits" box on the page itself.
 */

function sumBy<T>(rows: T[], amount: (row: T) => number): number {
  return rows.reduce((total, row) => total + amount(row), 0);
}

export interface PeriodComparison {
  current: number;
  previous: number;
  /** null when `previous` is 0 -- nothing to compare against, not a +Infinity%. */
  pctChange: number | null;
}

export function compareToPreviousPeriod(current: number, previous: number): PeriodComparison {
  const pctChange = previous === 0 ? null : ((current - previous) / Math.abs(previous)) * 100;
  return { current, previous, pctChange };
}

// ---------------------------------------------------------------- Sales --

export interface SalesRevenueRow {
  id: string;
  total_amount: number;
  created_by: string | null;
}

export interface SalesLineRow {
  sale_id: string;
  product_id: string;
  bags: number;
  pack_kg: number;
  line_total: number;
}

export interface SalesAggregate {
  revenue: PeriodComparison;
  bagsSold: PeriodComparison;
  /** bagsSold converted to kg per line (display-only -- bags stays the stored/authoritative figure). */
  kgSold: PeriodComparison;
  voidCount: number;
  returnCount: number;
  byProduct: { productId: string; revenue: number; bags: number; kg: number }[];
  bySeller: { sellerId: string; revenue: number; bags: number; kg: number }[];
}

export function aggregateSales(params: {
  currentSales: SalesRevenueRow[];
  previousSales: { total_amount: number }[];
  currentLines: SalesLineRow[];
  previousLines: { bags: number; pack_kg: number }[];
  voidCount: number;
  returnCount: number;
}): SalesAggregate {
  const currentRevenue = sumBy(params.currentSales, (s) => s.total_amount);
  const previousRevenue = sumBy(params.previousSales, (s) => s.total_amount);
  const currentBags = sumBy(params.currentLines, (l) => l.bags);
  const previousBags = sumBy(params.previousLines, (l) => l.bags);
  const currentKg = sumBy(params.currentLines, (l) => l.bags * l.pack_kg);
  const previousKg = sumBy(params.previousLines, (l) => l.bags * l.pack_kg);

  const sellerBySaleId = new Map(params.currentSales.map((s) => [s.id, s.created_by ?? "unknown"]));
  const byProductMap = new Map<string, { revenue: number; bags: number; kg: number }>();
  const bySellerMap = new Map<string, { revenue: number; bags: number; kg: number }>();

  for (const line of params.currentLines) {
    const product = byProductMap.get(line.product_id) ?? { revenue: 0, bags: 0, kg: 0 };
    product.revenue += line.line_total;
    product.bags += line.bags;
    product.kg += line.bags * line.pack_kg;
    byProductMap.set(line.product_id, product);

    const sellerId = sellerBySaleId.get(line.sale_id) ?? "unknown";
    const seller = bySellerMap.get(sellerId) ?? { revenue: 0, bags: 0, kg: 0 };
    seller.revenue += line.line_total;
    seller.bags += line.bags;
    seller.kg += line.bags * line.pack_kg;
    bySellerMap.set(sellerId, seller);
  }

  return {
    revenue: compareToPreviousPeriod(currentRevenue, previousRevenue),
    bagsSold: compareToPreviousPeriod(currentBags, previousBags),
    kgSold: compareToPreviousPeriod(currentKg, previousKg),
    voidCount: params.voidCount,
    returnCount: params.returnCount,
    byProduct: [...byProductMap.entries()].map(([productId, v]) => ({ productId, ...v })),
    bySeller: [...bySellerMap.entries()].map(([sellerId, v]) => ({ sellerId, ...v })),
  };
}

// ------------------------------------------------------------ Purchases --

export interface PurchaseRow {
  quantity_kg: number;
  unit_price: number;
}

export interface PurchasesAggregate {
  spend: PeriodComparison;
  deliveryCount: PeriodComparison;
  /** accounts_payable_as_of, end of this period vs. end of the previous one. */
  payablesOutstanding: PeriodComparison;
}

export function aggregatePurchases(params: {
  currentPurchases: PurchaseRow[];
  previousPurchases: PurchaseRow[];
  currentPayablesOutstanding: number;
  previousPayablesOutstanding: number;
}): PurchasesAggregate {
  const currentSpend = sumBy(params.currentPurchases, (p) => p.quantity_kg * p.unit_price);
  const previousSpend = sumBy(params.previousPurchases, (p) => p.quantity_kg * p.unit_price);

  return {
    spend: compareToPreviousPeriod(currentSpend, previousSpend),
    deliveryCount: compareToPreviousPeriod(params.currentPurchases.length, params.previousPurchases.length),
    payablesOutstanding: compareToPreviousPeriod(params.currentPayablesOutstanding, params.previousPayablesOutstanding),
  };
}

// ------------------------------------------------------- Production & wastage --

export interface BatchRow {
  bags_produced: number;
  pack_kg: number;
  variance_status: string;
  loss_over_limit: boolean;
}

export interface WastageRow {
  valued_amount: number | null;
  reason: string;
  location: string | null;
}

export interface ProductionAndWastageAggregate {
  batchCount: PeriodComparison;
  bagsProduced: PeriodComparison;
  /** bagsProduced converted to kg per batch (display-only -- bags stays the stored/authoritative figure). */
  kgProduced: PeriodComparison;
  overLimitCount: PeriodComparison;
  wastageLoss: PeriodComparison;
  wastageByReason: { reason: string; amount: number }[];
  wastageByLocation: { location: string; amount: number }[];
}

function isOverLimitBatch(batch: BatchRow): boolean {
  return batch.variance_status === "over_limit" || batch.loss_over_limit;
}

export function aggregateProductionAndWastage(params: {
  currentBatches: BatchRow[];
  previousBatches: BatchRow[];
  currentWastage: WastageRow[];
  previousWastage: WastageRow[];
}): ProductionAndWastageAggregate {
  const currentBags = sumBy(params.currentBatches, (b) => b.bags_produced);
  const previousBags = sumBy(params.previousBatches, (b) => b.bags_produced);
  const currentKg = sumBy(params.currentBatches, (b) => b.bags_produced * b.pack_kg);
  const previousKg = sumBy(params.previousBatches, (b) => b.bags_produced * b.pack_kg);
  const currentOverLimit = params.currentBatches.filter(isOverLimitBatch).length;
  const previousOverLimit = params.previousBatches.filter(isOverLimitBatch).length;
  const currentWastageTotal = sumBy(params.currentWastage, (w) => w.valued_amount ?? 0);
  const previousWastageTotal = sumBy(params.previousWastage, (w) => w.valued_amount ?? 0);

  const byReasonMap = new Map<string, number>();
  const byLocationMap = new Map<string, number>();
  for (const w of params.currentWastage) {
    const amount = w.valued_amount ?? 0;
    byReasonMap.set(w.reason, (byReasonMap.get(w.reason) ?? 0) + amount);
    const location = w.location ?? "unknown";
    byLocationMap.set(location, (byLocationMap.get(location) ?? 0) + amount);
  }

  return {
    batchCount: compareToPreviousPeriod(params.currentBatches.length, params.previousBatches.length),
    bagsProduced: compareToPreviousPeriod(currentBags, previousBags),
    kgProduced: compareToPreviousPeriod(currentKg, previousKg),
    overLimitCount: compareToPreviousPeriod(currentOverLimit, previousOverLimit),
    wastageLoss: compareToPreviousPeriod(currentWastageTotal, previousWastageTotal),
    wastageByReason: [...byReasonMap.entries()].map(([reason, amount]) => ({ reason, amount })),
    wastageByLocation: [...byLocationMap.entries()].map(([location, amount]) => ({ location, amount })),
  };
}

// ------------------------------------------------------------ Commission --

export type CommissionRoleBucket = "seller" | "production" | "formula" | "management";

export const COMMISSION_ROLE_BUCKETS: CommissionRoleBucket[] = ["seller", "production", "formula", "management"];

export interface CommissionFlowRow {
  role: CommissionRoleBucket;
  amount: number;
}

export interface CommissionOwedRow {
  role: CommissionRoleBucket;
  owed: number;
}

export interface CommissionAggregate {
  accrued: PeriodComparison;
  paid: PeriodComparison;
  /** commission_payable_as_of, end of this period vs. end of the previous one. */
  owed: PeriodComparison;
  byRole: { role: CommissionRoleBucket; accrued: number; paid: number; owed: number }[];
}

export function aggregateCommission(params: {
  currentAccrual: CommissionFlowRow[];
  previousAccrual: CommissionFlowRow[];
  currentPayments: CommissionFlowRow[];
  previousPayments: CommissionFlowRow[];
  owed: CommissionOwedRow[];
  currentOwedTotal: number;
  previousOwedTotal: number;
}): CommissionAggregate {
  const currentAccruedTotal = sumBy(params.currentAccrual, (r) => r.amount);
  const previousAccruedTotal = sumBy(params.previousAccrual, (r) => r.amount);
  const currentPaidTotal = sumBy(params.currentPayments, (r) => r.amount);
  const previousPaidTotal = sumBy(params.previousPayments, (r) => r.amount);

  const byRole = COMMISSION_ROLE_BUCKETS.map((role) => ({
    role,
    accrued: sumBy(params.currentAccrual.filter((r) => r.role === role), (r) => r.amount),
    paid: sumBy(params.currentPayments.filter((r) => r.role === role), (r) => r.amount),
    owed: sumBy(params.owed.filter((r) => r.role === role), (r) => r.owed),
  }));

  return {
    accrued: compareToPreviousPeriod(currentAccruedTotal, previousAccruedTotal),
    paid: compareToPreviousPeriod(currentPaidTotal, previousPaidTotal),
    owed: compareToPreviousPeriod(params.currentOwedTotal, params.previousOwedTotal),
    byRole,
  };
}

// -------------------------------------------------------- Customer debts --

export interface CustomerDebtsAggregate {
  /** customer_receivables_as_of, end of this period vs. end of the previous one. */
  totalOutstanding: PeriodComparison;
}

export function aggregateCustomerDebts(params: { currentOutstanding: number; previousOutstanding: number }): CustomerDebtsAggregate {
  return {
    totalOutstanding: compareToPreviousPeriod(params.currentOutstanding, params.previousOutstanding),
  };
}

// --------------------------------------------------------- Stock snapshot --

export interface StockSnapshotAggregate {
  /** rm_inventory_value_as_of, end of this period vs. end of the previous one. */
  rawMaterialValue: PeriodComparison;
  /** fg_inventory_value_as_of, end of this period vs. end of the previous one. */
  finishedGoodsValue: PeriodComparison;
  /** Current count only -- rm_stock_summary / fg_stock_summary have no historical equivalent. */
  belowMinimumCount: number;
}

export function aggregateStockSnapshot(params: {
  currentRawMaterialValue: number;
  previousRawMaterialValue: number;
  currentFinishedGoodsValue: number;
  previousFinishedGoodsValue: number;
  belowMinimumCount: number;
}): StockSnapshotAggregate {
  return {
    rawMaterialValue: compareToPreviousPeriod(params.currentRawMaterialValue, params.previousRawMaterialValue),
    finishedGoodsValue: compareToPreviousPeriod(params.currentFinishedGoodsValue, params.previousFinishedGoodsValue),
    belowMinimumCount: params.belowMinimumCount,
  };
}

// -------------------------------------------------------------- KPI row --

export interface KpiRow {
  salesRevenue: PeriodComparison;
  purchasesSpend: PeriodComparison;
  bagsProduced: PeriodComparison;
  /** bagsProduced converted to kg (display-only). */
  bagsProducedKg: PeriodComparison;
  wastageLoss: PeriodComparison;
  customerReceivables: PeriodComparison;
}

export function buildKpiRow(params: {
  sales: SalesAggregate;
  purchases: PurchasesAggregate;
  production: ProductionAndWastageAggregate;
  customerDebts: CustomerDebtsAggregate;
}): KpiRow {
  return {
    salesRevenue: params.sales.revenue,
    purchasesSpend: params.purchases.spend,
    bagsProduced: params.production.bagsProduced,
    bagsProducedKg: params.production.kgProduced,
    wastageLoss: params.production.wastageLoss,
    customerReceivables: params.customerDebts.totalOutstanding,
  };
}
