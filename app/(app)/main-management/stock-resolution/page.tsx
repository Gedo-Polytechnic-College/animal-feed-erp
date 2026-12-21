import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { StockResolutionClient } from "./stock-resolution-client";
import type { Transfer, TransferCase, StockAdjustment, WastageRecord, Product, RawMaterial } from "@/lib/supabase/types";

/** MM-29: Stock & Transfer Resolution -- open transfer cases, pending
 * stock adjustments, and pending wastage requests (Phase 7A item 4),
 * all decided only by User 5. */
export default async function StockResolutionPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();

  const [{ data: cases }, { data: transfers }, { data: adjustments }, { data: wastageRecords }, { data: rawMaterials }, { data: products }] =
    await Promise.all([
      supabase.from("transfer_cases").select("*").eq("status", "open").order("reported_at"),
      supabase.from("transfers").select("*"),
      supabase.from("stock_adjustments").select("*").eq("status", "pending").order("requested_at"),
      supabase.from("wastage_records").select("*").eq("status", "pending").order("requested_at"),
      supabase.from("raw_materials").select("*"),
      supabase.from("products").select("*"),
    ]);

  const transfersById = new Map(((transfers ?? []) as Transfer[]).map((tr) => [tr.id, tr]));

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuMainManagement.stockTransferResolution")}</h1>
      <StockResolutionClient
        openCases={(cases ?? []) as TransferCase[]}
        transfersById={transfersById}
        pendingAdjustments={(adjustments ?? []) as StockAdjustment[]}
        pendingWastage={(wastageRecords ?? []) as WastageRecord[]}
        rawMaterials={(rawMaterials ?? []) as RawMaterial[]}
        products={(products ?? []) as Product[]}
        viewerId={auth.user?.id ?? null}
      />
    </div>
  );
}
