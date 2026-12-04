import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { ComingSoon } from "@/components/states/coming-soon";
import { StockAdjustmentsListClient } from "./stock-adjustments-list-client";
import type { StockAdjustment, RawMaterial, Product } from "@/lib/supabase/types";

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
  if (role !== "production" && role !== "seller" && role !== "main_admin") {
    return <ComingSoon label={t("menuProduction.stockAdjustments")} />;
  }
  const effectiveRole: "production" | "seller" = role === "seller" ? "seller" : "production";

  const [{ data: adjustments }, { data: rawMaterials }, { data: products }] = await Promise.all([
    supabase.from("stock_adjustments").select("*").order("requested_at", { ascending: false }),
    supabase.from("raw_materials").select("*").eq("active", true).order("name"),
    supabase.from("products").select("*").order("display_order"),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuProduction.stockAdjustments")}</h1>
      <StockAdjustmentsListClient
        role={effectiveRole}
        adjustments={(adjustments ?? []) as StockAdjustment[]}
        rawMaterials={(rawMaterials ?? []) as RawMaterial[]}
        products={(products ?? []) as Product[]}
      />
    </div>
  );
}
