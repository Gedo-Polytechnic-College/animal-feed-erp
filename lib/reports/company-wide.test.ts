import { describe, expect, it } from "vitest";
import {
  aggregateCommission,
  aggregateCustomerDebts,
  aggregateProductionAndWastage,
  aggregatePurchases,
  aggregateSales,
  aggregateStockSnapshot,
  buildKpiRow,
  compareToPreviousPeriod,
} from "./company-wide";

describe("compareToPreviousPeriod", () => {
  it("computes a positive percentage change when current is higher", () => {
    expect(compareToPreviousPeriod(120, 100)).toEqual({ current: 120, previous: 100, pctChange: 20 });
  });

  it("computes a negative percentage change when current is lower", () => {
    expect(compareToPreviousPeriod(80, 100)).toEqual({ current: 80, previous: 100, pctChange: -20 });
  });

  it("returns null pctChange when the previous period was zero, not Infinity", () => {
    const result = compareToPreviousPeriod(500, 0);
    expect(result.pctChange).toBeNull();
    expect(result.current).toBe(500);
    expect(result.previous).toBe(0);
  });

  it("returns null pctChange when both periods are zero", () => {
    expect(compareToPreviousPeriod(0, 0).pctChange).toBeNull();
  });

  it("handles a negative previous value (e.g. a net-debt-collection period) using its magnitude", () => {
    // previous = -50 (debt shrank by 50), current = -100 (debt shrank by 100):
    // a bigger favourable swing, not a percentage blown up by a negative denominator.
    expect(compareToPreviousPeriod(-100, -50).pctChange).toBe(-100);
  });
});

describe("aggregateSales", () => {
  it("returns all zeros and empty breakdowns for a period with no sales", () => {
    const result = aggregateSales({
      currentSales: [],
      previousSales: [],
      currentLines: [],
      previousLines: [],
      voidCount: 0,
      returnCount: 0,
    });
    expect(result.revenue).toEqual({ current: 0, previous: 0, pctChange: null });
    expect(result.bagsSold).toEqual({ current: 0, previous: 0, pctChange: null });
    expect(result.kgSold).toEqual({ current: 0, previous: 0, pctChange: null });
    expect(result.byProduct).toEqual([]);
    expect(result.bySeller).toEqual([]);
  });

  it("sums revenue and bags, and groups by product and by seller", () => {
    const result = aggregateSales({
      currentSales: [
        { id: "sale-1", total_amount: 1000, created_by: "seller-a" },
        { id: "sale-2", total_amount: 500, created_by: "seller-b" },
      ],
      previousSales: [{ total_amount: 1200 }],
      currentLines: [
        { sale_id: "sale-1", product_id: "product-x", bags: 10, pack_kg: 50, line_total: 700 },
        { sale_id: "sale-1", product_id: "product-y", bags: 5, pack_kg: 25, line_total: 300 },
        { sale_id: "sale-2", product_id: "product-x", bags: 4, pack_kg: 50, line_total: 500 },
      ],
      previousLines: [{ bags: 20, pack_kg: 50 }],
      voidCount: 1,
      returnCount: 2,
    });

    expect(result.revenue).toEqual({ current: 1500, previous: 1200, pctChange: 25 });
    expect(result.bagsSold).toEqual({ current: 19, previous: 20, pctChange: -5 });
    // kg: product-x 10*50 + 5*25 (product-y) + 4*50 (product-x) = 500 + 125 + 200 = 825; previous: 20*50 = 1000.
    expect(result.kgSold).toEqual({ current: 825, previous: 1000, pctChange: -17.5 });
    expect(result.voidCount).toBe(1);
    expect(result.returnCount).toBe(2);

    expect(result.byProduct).toContainEqual({ productId: "product-x", revenue: 1200, bags: 14, kg: 700 });
    expect(result.byProduct).toContainEqual({ productId: "product-y", revenue: 300, bags: 5, kg: 125 });

    expect(result.bySeller).toContainEqual({ sellerId: "seller-a", revenue: 1000, bags: 15, kg: 625 });
    expect(result.bySeller).toContainEqual({ sellerId: "seller-b", revenue: 500, bags: 4, kg: 200 });
  });

  it("buckets a line whose sale has no created_by under 'unknown' instead of dropping it", () => {
    const result = aggregateSales({
      currentSales: [{ id: "sale-1", total_amount: 100, created_by: null }],
      previousSales: [],
      currentLines: [{ sale_id: "sale-1", product_id: "product-x", bags: 1, pack_kg: 50, line_total: 100 }],
      previousLines: [],
      voidCount: 0,
      returnCount: 0,
    });
    expect(result.bySeller).toEqual([{ sellerId: "unknown", revenue: 100, bags: 1, kg: 50 }]);
  });
});

describe("aggregatePurchases", () => {
  it("returns zeros for an empty period", () => {
    const result = aggregatePurchases({
      currentPurchases: [],
      previousPurchases: [],
      currentPayablesOutstanding: 0,
      previousPayablesOutstanding: 0,
    });
    expect(result.spend).toEqual({ current: 0, previous: 0, pctChange: null });
    expect(result.deliveryCount).toEqual({ current: 0, previous: 0, pctChange: null });
    expect(result.payablesOutstanding).toEqual({ current: 0, previous: 0, pctChange: null });
  });

  it("computes spend as quantity * unit price, summed, and compares the payables balance to the previous period-end", () => {
    const result = aggregatePurchases({
      currentPurchases: [
        { quantity_kg: 100, unit_price: 20 },
        { quantity_kg: 50, unit_price: 10 },
      ],
      previousPurchases: [{ quantity_kg: 100, unit_price: 20 }],
      currentPayablesOutstanding: 4500,
      previousPayablesOutstanding: 3000,
    });
    expect(result.spend).toEqual({ current: 2500, previous: 2000, pctChange: 25 });
    expect(result.deliveryCount).toEqual({ current: 2, previous: 1, pctChange: 100 });
    expect(result.payablesOutstanding).toEqual({ current: 4500, previous: 3000, pctChange: 50 });
  });
});

describe("aggregateProductionAndWastage", () => {
  it("returns zeros and empty breakdowns for an empty period", () => {
    const result = aggregateProductionAndWastage({
      currentBatches: [],
      previousBatches: [],
      currentWastage: [],
      previousWastage: [],
    });
    expect(result.batchCount).toEqual({ current: 0, previous: 0, pctChange: null });
    expect(result.bagsProduced).toEqual({ current: 0, previous: 0, pctChange: null });
    expect(result.kgProduced).toEqual({ current: 0, previous: 0, pctChange: null });
    expect(result.overLimitCount).toEqual({ current: 0, previous: 0, pctChange: null });
    expect(result.wastageLoss).toEqual({ current: 0, previous: 0, pctChange: null });
    expect(result.wastageByReason).toEqual([]);
    expect(result.wastageByLocation).toEqual([]);
  });

  it("counts a batch as over-limit from either variance_status or loss_over_limit, not just one", () => {
    const result = aggregateProductionAndWastage({
      currentBatches: [
        { bags_produced: 10, pack_kg: 50, variance_status: "over_limit", loss_over_limit: false },
        { bags_produced: 10, pack_kg: 50, variance_status: "ok", loss_over_limit: true },
        { bags_produced: 10, pack_kg: 50, variance_status: "ok", loss_over_limit: false },
      ],
      previousBatches: [],
      currentWastage: [],
      previousWastage: [],
    });
    expect(result.overLimitCount.current).toBe(2);
    expect(result.bagsProduced.current).toBe(30);
    expect(result.kgProduced.current).toBe(1500);
  });

  it("sums wastage loss by reason and by location, treating a null location as 'unknown'", () => {
    const result = aggregateProductionAndWastage({
      currentBatches: [],
      previousBatches: [],
      currentWastage: [
        { valued_amount: 100, reason: "torn_bag", location: "production_area" },
        { valued_amount: 50, reason: "torn_bag", location: "seller_warehouse" },
        { valued_amount: 30, reason: "expired", location: null },
        { valued_amount: null, reason: "other", location: "production_area" },
      ],
      previousWastage: [{ valued_amount: 40, reason: "expired", location: "production_area" }],
    });
    expect(result.wastageLoss).toEqual({ current: 180, previous: 40, pctChange: 350 });
    expect(result.wastageByReason).toContainEqual({ reason: "torn_bag", amount: 150 });
    expect(result.wastageByReason).toContainEqual({ reason: "expired", amount: 30 });
    expect(result.wastageByReason).toContainEqual({ reason: "other", amount: 0 });
    expect(result.wastageByLocation).toContainEqual({ location: "production_area", amount: 100 });
    expect(result.wastageByLocation).toContainEqual({ location: "seller_warehouse", amount: 50 });
    expect(result.wastageByLocation).toContainEqual({ location: "unknown", amount: 30 });
  });
});

describe("aggregateCommission", () => {
  it("returns zeros for every role bucket when nothing accrued, was paid, or is owed", () => {
    const result = aggregateCommission({
      currentAccrual: [],
      previousAccrual: [],
      currentPayments: [],
      previousPayments: [],
      owed: [],
      currentOwedTotal: 0,
      previousOwedTotal: 0,
    });
    expect(result.accrued).toEqual({ current: 0, previous: 0, pctChange: null });
    expect(result.paid).toEqual({ current: 0, previous: 0, pctChange: null });
    expect(result.owed).toEqual({ current: 0, previous: 0, pctChange: null });
    expect(result.byRole).toEqual([
      { role: "seller", accrued: 0, paid: 0, owed: 0 },
      { role: "production", accrued: 0, paid: 0, owed: 0 },
      { role: "formula", accrued: 0, paid: 0, owed: 0 },
      { role: "management", accrued: 0, paid: 0, owed: 0 },
    ]);
  });

  it("totals accrued/paid across roles, breaks each down by role, and compares the owed balance to the previous period-end", () => {
    const result = aggregateCommission({
      currentAccrual: [
        { role: "seller", amount: 250 },
        { role: "production", amount: 3000 },
        { role: "production", amount: 3000 },
      ],
      previousAccrual: [{ role: "seller", amount: 200 }],
      currentPayments: [{ role: "seller", amount: 250 }],
      previousPayments: [],
      owed: [
        { role: "seller", owed: 0 },
        { role: "production", owed: 6000 },
      ],
      currentOwedTotal: 6000,
      previousOwedTotal: 200,
    });
    expect(result.accrued).toEqual({ current: 6250, previous: 200, pctChange: 3025 });
    expect(result.paid).toEqual({ current: 250, previous: 0, pctChange: null });
    expect(result.owed).toEqual({ current: 6000, previous: 200, pctChange: 2900 });
    expect(result.byRole).toContainEqual({ role: "seller", accrued: 250, paid: 250, owed: 0 });
    expect(result.byRole).toContainEqual({ role: "production", accrued: 6000, paid: 0, owed: 6000 });
    expect(result.byRole).toContainEqual({ role: "formula", accrued: 0, paid: 0, owed: 0 });
  });
});

describe("aggregateCustomerDebts", () => {
  it("compares the receivables balance to the previous period-end, with a null pctChange when it was zero", () => {
    const result = aggregateCustomerDebts({ currentOutstanding: 0, previousOutstanding: 0 });
    expect(result.totalOutstanding).toEqual({ current: 0, previous: 0, pctChange: null });
  });

  it("shows a positive change when receivables grew and a negative one when they shrank", () => {
    expect(aggregateCustomerDebts({ currentOutstanding: 1500, previousOutstanding: 1000 }).totalOutstanding).toEqual({
      current: 1500,
      previous: 1000,
      pctChange: 50,
    });
    expect(aggregateCustomerDebts({ currentOutstanding: 400, previousOutstanding: 1000 }).totalOutstanding).toEqual({
      current: 400,
      previous: 1000,
      pctChange: -60,
    });
  });
});

describe("aggregateStockSnapshot", () => {
  it("compares raw-material and finished-goods value to the previous period-end, and passes the low-stock count through", () => {
    const result = aggregateStockSnapshot({
      currentRawMaterialValue: 50000,
      previousRawMaterialValue: 40000,
      currentFinishedGoodsValue: 20000,
      previousFinishedGoodsValue: 20000,
      belowMinimumCount: 3,
    });
    expect(result.rawMaterialValue).toEqual({ current: 50000, previous: 40000, pctChange: 25 });
    expect(result.finishedGoodsValue).toEqual({ current: 20000, previous: 20000, pctChange: 0 });
    expect(result.belowMinimumCount).toBe(3);
  });

  it("returns zeros for an empty inventory with no prior value to compare against", () => {
    const result = aggregateStockSnapshot({
      currentRawMaterialValue: 0,
      previousRawMaterialValue: 0,
      currentFinishedGoodsValue: 0,
      previousFinishedGoodsValue: 0,
      belowMinimumCount: 0,
    });
    expect(result.rawMaterialValue.pctChange).toBeNull();
    expect(result.finishedGoodsValue.pctChange).toBeNull();
    expect(result.belowMinimumCount).toBe(0);
  });
});

describe("buildKpiRow", () => {
  it("pulls each KPI from the section it already belongs to, without recomputing anything", () => {
    const sales = aggregateSales({
      currentSales: [],
      previousSales: [],
      currentLines: [],
      previousLines: [],
      voidCount: 0,
      returnCount: 0,
    });
    const purchases = aggregatePurchases({
      currentPurchases: [],
      previousPurchases: [],
      currentPayablesOutstanding: 0,
      previousPayablesOutstanding: 0,
    });
    const production = aggregateProductionAndWastage({
      currentBatches: [],
      previousBatches: [],
      currentWastage: [],
      previousWastage: [],
    });
    const customerDebts = aggregateCustomerDebts({ currentOutstanding: 0, previousOutstanding: 0 });

    const kpi = buildKpiRow({ sales, purchases, production, customerDebts });
    expect(kpi.salesRevenue).toBe(sales.revenue);
    expect(kpi.purchasesSpend).toBe(purchases.spend);
    expect(kpi.bagsProduced).toBe(production.bagsProduced);
    expect(kpi.bagsProducedKg).toBe(production.kgProduced);
    expect(kpi.wastageLoss).toBe(production.wastageLoss);
    expect(kpi.customerReceivables).toBe(customerDebts.totalOutstanding);
  });
});
