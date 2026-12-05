import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { OpeningStockClient } from "./opening-stock-client";
import type { RawMaterial, Product, RmMovement, FgMovement } from "@/lib/supabase/types";

/**
 * Phase 4.1: Main Admin only, one-time-only opening stock (decision:
 * each material/bucket and each product/location gets exactly one
 * entry; a later correction goes through a stock adjustment instead).
 * No cost field -- record_opening_stock is quantity-only; Q19-Q23
 * (costing) stay "Pending confirmation" either way.
 */
export default async function OpeningStockPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: materials }, { data: products }, { data: rmMovements }, { data: fgMovements }] = await Promise.all([
    supabase.from("raw_materials").select("*").order("name"),
    supabase.from("products").select("*").order("display_order"),
    supabase.from("rm_movements").select("*").eq("movement_type", "opening_stock"),
    supabase.from("fg_movements").select("*").eq("movement_type", "opening_stock"),
  ]);

  const recordedRmKeys = new Set(
    ((rmMovements ?? []) as RmMovement[]).map((m) => `${m.raw_material_id}:${m.bucket}`),
  );
  const recordedFgKeys = new Set(
    ((fgMovements ?? []) as FgMovement[]).map((m) => `${m.product_id}:${m.location}`),
  );

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuMainManagement.openingStock")}</h1>
      <OpeningStockClient
        materials={(materials as RawMaterial[] | null) ?? []}
        products={(products as Product[] | null) ?? []}
        recordedRmKeys={Array.from(recordedRmKeys)}
        recordedFgKeys={Array.from(recordedFgKeys)}
      />
    </div>
  );
}
