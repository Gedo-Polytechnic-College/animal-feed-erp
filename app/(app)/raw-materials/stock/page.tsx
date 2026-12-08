import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { RawMaterialStockClient, type RmStockSummaryWithMin } from "./raw-material-stock-client";
import type { RmStockSummary } from "@/lib/supabase/types";

/** P-02: Available, Restricted and Total per raw material, with low-stock
 * highlight against each material's own min_stock_kg (same rule as the
 * dashboard's LowStockCard -- lib/stock/low-stock-rule.ts). */
export default async function RawMaterialStockPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const [{ data }, { data: materials }] = await Promise.all([
    supabase.from("rm_stock_summary").select("*").order("raw_material_name"),
    supabase.from("raw_materials").select("id, min_stock_kg"),
  ]);

  const minStockByRm = new Map(
    (materials ?? []).map((m) => [m.id as string, m.min_stock_kg === null ? null : Number(m.min_stock_kg)]),
  );
  const rows: RmStockSummaryWithMin[] = ((data ?? []) as RmStockSummary[]).map((r) => ({
    ...r,
    min_stock_kg: minStockByRm.get(r.raw_material_id) ?? null,
  }));

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuProduction.rawMaterialStock")}</h1>
      <RawMaterialStockClient rows={rows} />
    </div>
  );
}
