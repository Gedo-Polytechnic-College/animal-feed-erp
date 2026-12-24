import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { RecordReceiptClient } from "./record-receipt-client";
import type { Purchase, PurchaseResolution, RawMaterial, SupplierName } from "@/lib/supabase/types";

/** P-04: record a physical delivery against a purchase, or a return after an approved resolution. */
export default async function RecordReceiptPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: purchases }, { data: resolutions }, { data: materials }, { data: suppliers }, { data: receipts }, { data: settingRows }] =
    await Promise.all([
      supabase.from("purchases").select("*").in("status", ["waiting_u5", "waiting_u4", "fully_approved"]).order("created_at", { ascending: false }),
      supabase.from("purchase_resolutions").select("*").eq("status", "approved").order("decided_at", { ascending: false }),
      supabase.from("raw_materials").select("*"),
      // Production has no RLS select on suppliers (management/main_admin/
      // auditor only) -- this narrow view is id/name only, see 0138.
      supabase.from("supplier_names").select("*"),
      supabase.from("rm_receipts").select("purchase_id, received_qty_kg"),
      supabase.from("settings").select("*").eq("key", "dates.max_backdate_days"),
    ]);
  const maxBackdateDays = Number(settingRows?.[0]?.value ?? 30);

  const receivedByPurchase = new Map<string, number>();
  for (const r of receipts ?? []) {
    receivedByPurchase.set(r.purchase_id, (receivedByPurchase.get(r.purchase_id) ?? 0) + r.received_qty_kg);
  }

  // Only resolutions with something still returnable (proposed - accepted - already returned > 0).
  const returnable = (resolutions as PurchaseResolution[] | null ?? []).filter(
    (r) =>
      ["return_to_supplier", "partial_return_partial_accept"].includes(r.resolution_type) &&
      r.proposed_quantity_kg - r.accepted_quantity_kg - r.returned_qty_kg > 0.001,
  );

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuProduction.receipts")}</h1>
      <RecordReceiptClient
        purchases={(purchases as Purchase[] | null) ?? []}
        resolutions={returnable}
        materials={(materials as RawMaterial[] | null) ?? []}
        suppliers={(suppliers as SupplierName[] | null) ?? []}
        receivedByPurchase={Object.fromEntries(receivedByPurchase)}
        maxBackdateDays={maxBackdateDays}
      />
    </div>
  );
}
