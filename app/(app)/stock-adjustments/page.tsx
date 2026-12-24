import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { ComingSoon } from "@/components/states/coming-soon";
import { StockAdjustmentsListClient } from "./stock-adjustments-list-client";
import type { StockAdjustment, RawMaterialName, Product } from "@/lib/supabase/types";

/** P-19/Q11: Production requests a raw-material or production-area
 * count; the Seller requests a seller-warehouse count. Only User 5 approves. */
export default async function StockAdjustmentsPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };

  const role = profile?.role;
  if (role !== "production" && role !== "seller" && role !== "main_admin" && role !== "auditor") {
    return <ComingSoon label={t("menuProduction.stockAdjustments")} />;
  }
  const effectiveRole: "production" | "seller" = role === "seller" ? "seller" : "production";
  // Nav audit (2026-12-24): the Auditor reads this table the same as
  // every other role (0075's stock_adjustments_select_auditor policy),
  // but never requests one -- request_stock_adjustment's own role check
  // doesn't allow it either.
  const canRequest = role !== "auditor";

  const [{ data: adjustments }, { data: rawMaterials }, { data: products }] = await Promise.all([
    supabase.from("stock_adjustments").select("*").order("requested_at", { ascending: false }),
    // Seller has stock_adjustments_select but no raw_materials_select --
    // this narrow view is id/name/active only, see 0138.
    supabase.from("raw_material_names").select("*").eq("active", true).order("name"),
    supabase.from("products").select("*").order("display_order"),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuProduction.stockAdjustments")}</h1>
      <StockAdjustmentsListClient
        role={effectiveRole}
        canRequest={canRequest}
        adjustments={(adjustments ?? []) as StockAdjustment[]}
        rawMaterials={(rawMaterials ?? []) as RawMaterialName[]}
        products={(products ?? []) as Product[]}
      />
    </div>
  );
}
