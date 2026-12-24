import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { getPeriodRange, getPreviousPeriodRange, type ReportPeriod } from "@/lib/reports/period";
import {
  aggregateCommission,
  aggregateCustomerDebts,
  aggregateProductionAndWastage,
  aggregatePurchases,
  aggregateSales,
  aggregateStockSnapshot,
  buildKpiRow,
  COMMISSION_ROLE_BUCKETS,
  type CommissionAggregate,
  type CommissionFlowRow,
  type CommissionOwedRow,
  type CommissionRoleBucket,
  type CustomerDebtsAggregate,
  type KpiRow,
  type ProductionAndWastageAggregate,
  type PurchasesAggregate,
  type SalesAggregate,
  type StockSnapshotAggregate,
} from "@/lib/reports/company-wide";
import { getLowStockWarnings } from "@/lib/stock/low-stock";
import type { BalanceSheetAsOf } from "@/lib/supabase/types";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface CompanyWideReportData {
  kpi: KpiRow;
  sales: SalesAggregate;
  purchases: PurchasesAggregate;
  production: ProductionAndWastageAggregate;
  commission: CommissionAggregate;
  customerDebts: CustomerDebtsAggregate;
  stock: StockSnapshotAggregate;
  productNameById: Map<string, string>;
  sellerNameById: Map<string, string>;
}

/** The last calendar day inside a [start, end) range (`end` is exclusive). */
function lastDayOf(range: { end: string }): string {
  return new Date(Date.parse(range.end) - 1).toISOString().slice(0, 10);
}

function resolveCommissionRole(
  row: { beneficiary_type: string; beneficiary_id: string },
  roleByProfileId: Map<string, string>,
): CommissionRoleBucket {
  if (row.beneficiary_type === "worker") return "production";
  const role = roleByProfileId.get(row.beneficiary_id);
  return (COMMISSION_ROLE_BUCKETS as string[]).includes(role ?? "") ? (role as CommissionRoleBucket) : "management";
}

export async function buildCompanyWideReportData(supabase: Supabase, period: ReportPeriod): Promise<CompanyWideReportData> {
  const current = getPeriodRange(period);
  const previous = getPreviousPeriodRange(period, current.start);
  const currentAsOf = lastDayOf(current);
  const previousAsOf = lastDayOf(previous);

  const [
    { data: currentSales },
    { data: previousSales },
    { count: voidCount },
    { count: returnCount },
    { data: currentPurchases },
    { data: previousPurchases },
    { data: currentBatches },
    { data: previousBatches },
    { data: currentWastage },
    { data: previousWastage },
    { data: currentAccrual },
    { data: previousAccrual },
    { data: currentPayments },
    { data: previousPayments },
    { data: owed },
    { data: profiles },
    { data: currentBalanceSheet },
    { data: previousBalanceSheet },
    { data: products },
    lowStock,
  ] = await Promise.all([
    supabase
      .from("sales")
      .select("id, total_amount, created_by")
      .gte("sale_date", current.start)
      .lt("sale_date", current.end)
      .neq("status", "voided"),
    supabase
      .from("sales")
      .select("id, total_amount")
      .gte("sale_date", previous.start)
      .lt("sale_date", previous.end)
      .neq("status", "voided"),
    supabase
      .from("void_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "approved")
      .gte("decided_at", current.start)
      .lt("decided_at", current.end),
    supabase
      .from("returns")
      .select("id", { count: "exact", head: true })
      .eq("status", "verified")
      .gte("verified_at", current.start)
      .lt("verified_at", current.end),
    supabase
      .from("purchases")
      .select("quantity_kg, unit_price")
      .eq("status", "fully_approved")
      .gte("purchase_date", current.start)
      .lt("purchase_date", current.end),
    supabase
      .from("purchases")
      .select("quantity_kg, unit_price")
      .eq("status", "fully_approved")
      .gte("purchase_date", previous.start)
      .lt("purchase_date", previous.end),
    supabase
      .from("batches")
      .select("bags_produced, product_id, variance_status, loss_over_limit")
      .gte("batch_date", current.start)
      .lt("batch_date", current.end),
    supabase
      .from("batches")
      .select("bags_produced, product_id, variance_status, loss_over_limit")
      .gte("batch_date", previous.start)
      .lt("batch_date", previous.end),
    supabase
      .from("wastage_records")
      .select("valued_amount, reason, location")
      .eq("status", "approved")
      .gte("decided_at", current.start)
      .lt("decided_at", current.end),
    supabase
      .from("wastage_records")
      .select("valued_amount, reason, location")
      .eq("status", "approved")
      .gte("decided_at", previous.start)
      .lt("decided_at", previous.end),
    supabase
      .from("commission_accrual")
      .select("beneficiary_type, beneficiary_id, amount")
      .gte("batch_date", current.start)
      .lt("batch_date", current.end),
    supabase
      .from("commission_accrual")
      .select("beneficiary_type, beneficiary_id, amount")
      .gte("batch_date", previous.start)
      .lt("batch_date", previous.end),
    supabase
      .from("commission_payments")
      .select("beneficiary_type, worker_id, profile_id, amount")
      .gte("created_at", current.start)
      .lt("created_at", current.end),
    supabase
      .from("commission_payments")
      .select("beneficiary_type, worker_id, profile_id, amount")
      .gte("created_at", previous.start)
      .lt("created_at", previous.end),
    supabase.from("commission_owed").select("beneficiary_type, beneficiary_id, owed"),
    supabase.from("profiles").select("id, role, full_name"),
    supabase.rpc("balance_sheet_as_of", { p_as_of_date: currentAsOf }),
    supabase.rpc("balance_sheet_as_of", { p_as_of_date: previousAsOf }),
    supabase.from("products").select("id, name, pack_kg"),
    getLowStockWarnings(supabase),
  ]);

  const currentSaleIds = (currentSales ?? []).map((s) => s.id as string);
  const previousSaleIds = ((previousSales ?? []) as { id: string }[]).map((s) => s.id);

  const [{ data: currentLines }, { data: previousLines }] = await Promise.all([
    currentSaleIds.length
      ? supabase.from("sale_lines").select("sale_id, product_id, bags, line_total").in("sale_id", currentSaleIds)
      : Promise.resolve({ data: [] as { sale_id: string; product_id: string; bags: number; line_total: number }[] }),
    previousSaleIds.length
      ? supabase.from("sale_lines").select("product_id, bags").in("sale_id", previousSaleIds)
      : Promise.resolve({ data: [] as { product_id: string; bags: number }[] }),
  ]);

  const roleByProfileId = new Map(((profiles ?? []) as { id: string; role: string }[]).map((p) => [p.id, p.role]));
  const packKgByProductId = new Map(((products ?? []) as { id: string; name: string; pack_kg: number }[]).map((p) => [p.id, p.pack_kg]));

  const commissionAccrualRows: CommissionFlowRow[] = (
    (currentAccrual ?? []) as { beneficiary_type: string; beneficiary_id: string; amount: number }[]
  ).map((r) => ({ role: resolveCommissionRole(r, roleByProfileId), amount: Number(r.amount) }));
  const previousCommissionAccrualRows: CommissionFlowRow[] = (
    (previousAccrual ?? []) as { beneficiary_type: string; beneficiary_id: string; amount: number }[]
  ).map((r) => ({ role: resolveCommissionRole(r, roleByProfileId), amount: Number(r.amount) }));

  const paymentBeneficiaryId = (row: { beneficiary_type: string; worker_id: string | null; profile_id: string | null }) =>
    row.beneficiary_type === "worker" ? (row.worker_id ?? "") : (row.profile_id ?? "");
  const commissionPaymentRows: CommissionFlowRow[] = (
    (currentPayments ?? []) as { beneficiary_type: string; worker_id: string | null; profile_id: string | null; amount: number }[]
  ).map((r) => ({ role: resolveCommissionRole({ beneficiary_type: r.beneficiary_type, beneficiary_id: paymentBeneficiaryId(r) }, roleByProfileId), amount: Number(r.amount) }));
  const previousCommissionPaymentRows: CommissionFlowRow[] = (
    (previousPayments ?? []) as { beneficiary_type: string; worker_id: string | null; profile_id: string | null; amount: number }[]
  ).map((r) => ({ role: resolveCommissionRole({ beneficiary_type: r.beneficiary_type, beneficiary_id: paymentBeneficiaryId(r) }, roleByProfileId), amount: Number(r.amount) }));

  const owedRows: CommissionOwedRow[] = ((owed ?? []) as { beneficiary_type: string; beneficiary_id: string; owed: number }[]).map(
    (r) => ({ role: resolveCommissionRole(r, roleByProfileId), owed: Number(r.owed) }),
  );

  const currentBs = ((currentBalanceSheet ?? [])[0] ?? null) as BalanceSheetAsOf | null;
  const previousBs = ((previousBalanceSheet ?? [])[0] ?? null) as BalanceSheetAsOf | null;

  const sales = aggregateSales({
    currentSales: (currentSales ?? []) as { id: string; total_amount: number; created_by: string | null }[],
    previousSales: (previousSales ?? []) as { total_amount: number }[],
    currentLines: ((currentLines ?? []) as { sale_id: string; product_id: string; bags: number; line_total: number }[]).map((l) => ({
      ...l,
      pack_kg: packKgByProductId.get(l.product_id) ?? 50,
    })),
    previousLines: ((previousLines ?? []) as { product_id: string; bags: number }[]).map((l) => ({
      bags: l.bags,
      pack_kg: packKgByProductId.get(l.product_id) ?? 50,
    })),
    voidCount: voidCount ?? 0,
    returnCount: returnCount ?? 0,
  });

  const purchases = aggregatePurchases({
    currentPurchases: (currentPurchases ?? []) as { quantity_kg: number; unit_price: number }[],
    previousPurchases: (previousPurchases ?? []) as { quantity_kg: number; unit_price: number }[],
    currentPayablesOutstanding: currentBs?.accounts_payable ?? 0,
    previousPayablesOutstanding: previousBs?.accounts_payable ?? 0,
  });

  const production = aggregateProductionAndWastage({
    currentBatches: ((currentBatches ?? []) as { bags_produced: number; product_id: string; variance_status: string; loss_over_limit: boolean }[]).map((b) => ({
      ...b,
      pack_kg: packKgByProductId.get(b.product_id) ?? 50,
    })),
    previousBatches: ((previousBatches ?? []) as { bags_produced: number; product_id: string; variance_status: string; loss_over_limit: boolean }[]).map((b) => ({
      ...b,
      pack_kg: packKgByProductId.get(b.product_id) ?? 50,
    })),
    currentWastage: (currentWastage ?? []) as { valued_amount: number | null; reason: string; location: string | null }[],
    previousWastage: (previousWastage ?? []) as { valued_amount: number | null; reason: string; location: string | null }[],
  });

  const commission = aggregateCommission({
    currentAccrual: commissionAccrualRows,
    previousAccrual: previousCommissionAccrualRows,
    currentPayments: commissionPaymentRows,
    previousPayments: previousCommissionPaymentRows,
    owed: owedRows,
    currentOwedTotal: currentBs?.commission_payable ?? 0,
    previousOwedTotal: previousBs?.commission_payable ?? 0,
  });

  const customerDebts = aggregateCustomerDebts({
    currentOutstanding: currentBs?.customer_receivables ?? 0,
    previousOutstanding: previousBs?.customer_receivables ?? 0,
  });

  const stock = aggregateStockSnapshot({
    currentRawMaterialValue: currentBs?.raw_material_inventory ?? 0,
    previousRawMaterialValue: previousBs?.raw_material_inventory ?? 0,
    currentFinishedGoodsValue: currentBs?.finished_goods_inventory ?? 0,
    previousFinishedGoodsValue: previousBs?.finished_goods_inventory ?? 0,
    belowMinimumCount: lowStock.rawMaterials.length + lowStock.products.length,
  });

  const kpi = buildKpiRow({ sales, purchases, production, customerDebts });

  const productNameById = new Map(((products ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name]));
  const sellerNameById = new Map(
    ((profiles ?? []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name]),
  );

  return { kpi, sales, purchases, production, commission, customerDebts, stock, productNameById, sellerNameById };
}
