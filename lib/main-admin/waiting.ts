import "server-only";
import type { getTranslations } from "next-intl/server";
import type { createClient } from "@/lib/supabase/server";

export type WaitingItem = { category: string; label: string; href: string };

type Translator = Awaited<ReturnType<typeof getTranslations>>;

function formatQuantity(quantity: number, itemType: "raw_material" | "finished_goods", t: Translator): string {
  const unitLabel = itemType === "raw_material" ? t("app.unitKg") : t("app.unitBags");
  return `${quantity.toLocaleString(undefined, { maximumFractionDigits: 3 })} ${unitLabel}`;
}

/**
 * Phase 4.2 item 7, five categories (0091: held batches are no longer one
 * of them -- a variance-warning-only batch is an information notification
 * to Main Admin, never a decision waiting here; transfer count-mismatch
 * cases are deliberately left out too, per your answer), plus pending
 * wastage requests added in Phase 7A (item 63: "approved only by Main
 * Admin", the same decision shape as a stock adjustment -- missing here
 * was an oversight, not a decision to exclude it, unlike the two above.
 * Each links straight to the screen that decides it.
 */
export async function getWaitingForMainAdmin(
  supabase: Awaited<ReturnType<typeof createClient>>,
  t: Translator,
): Promise<WaitingItem[]> {
  const [
    { data: purchases },
    { data: proposals },
    { data: voidRequests },
    { data: adjustments },
    { data: pendingReturns },
    { data: wastageRecords },
  ] = await Promise.all([
    supabase.from("purchases").select("id, purchase_no").eq("status", "waiting_u5"),
    supabase.from("price_proposals").select("id").eq("status", "pending"),
    supabase.from("void_requests").select("id, sale_id, sales ( sale_no )").eq("status", "pending"),
    supabase.from("stock_adjustments").select("id, item_type, counted_quantity").eq("status", "pending"),
    supabase.from("returns").select("id, void_request_id, void_requests ( sale_id, sales ( sale_no ) )").eq("status", "pending_verification"),
    supabase.from("wastage_records").select("id, item_type, quantity").eq("status", "pending"),
  ]);

  const items: WaitingItem[] = [];

  for (const p of purchases ?? []) {
    items.push({ category: "purchase", label: `P-${String(p.purchase_no).padStart(4, "0")}`, href: `/purchases/${p.id}` });
  }
  for (const pr of proposals ?? []) {
    items.push({ category: "price_proposal", label: pr.id, href: "/main-management/prices" });
  }
  for (const v of voidRequests ?? []) {
    const saleNo = (v as unknown as { sales: { sale_no: number } | null }).sales?.sale_no;
    items.push({
      category: "void_request",
      label: saleNo ? `S-${String(saleNo).padStart(4, "0")}` : v.id,
      href: `/sales/${v.sale_id}`,
    });
  }
  for (const a of adjustments ?? []) {
    items.push({
      category: "stock_adjustment",
      label: formatQuantity(a.counted_quantity, a.item_type, t),
      href: "/main-management/stock-resolution",
    });
  }
  for (const r of pendingReturns ?? []) {
    const voidRequest = (r as unknown as { void_requests: { sale_id: string; sales: { sale_no: number } | null } | null }).void_requests;
    const saleNo = voidRequest?.sales?.sale_no;
    items.push({
      category: "return_to_verify",
      label: saleNo ? `S-${String(saleNo).padStart(4, "0")}` : r.id,
      href: voidRequest ? `/sales/${voidRequest.sale_id}` : "/sales",
    });
  }
  for (const w of wastageRecords ?? []) {
    items.push({
      category: "wastage_request",
      label: formatQuantity(w.quantity, w.item_type, t),
      href: "/main-management/stock-resolution",
    });
  }

  return items;
}
