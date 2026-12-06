import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { StockSettingsClient } from "./stock-settings-client";
import type { RawMaterial, Product, ProductStockSetting } from "@/lib/supabase/types";

/** Phase 4.2 item 2: a minimum stock level per raw material (kg) and
 * per product (bags), Main Admin only. A product's minimum lives in
 * product_stock_settings, not on products itself -- see 0071. */
export default async function StockSettingsPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: materials }, { data: products }, { data: settings }] = await Promise.all([
    supabase.from("raw_materials").select("*").eq("active", true).order("name"),
    supabase.from("products").select("*").order("display_order"),
    supabase.from("product_stock_settings").select("*"),
  ]);
  const minByProduct = new Map(
    ((settings ?? []) as ProductStockSetting[]).map((s) => [s.product_id, s.min_stock_bags]),
  );

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuMainManagement.minimumStockLevels")}</h1>
      <StockSettingsClient
        materials={(materials ?? []) as RawMaterial[]}
        products={(products ?? []) as Product[]}
        minByProduct={Object.fromEntries(minByProduct)}
      />
    </div>
  );
}
