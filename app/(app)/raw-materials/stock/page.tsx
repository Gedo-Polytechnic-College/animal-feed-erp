import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { RawMaterialStockClient } from "./raw-material-stock-client";
import type { RmStockSummary } from "@/lib/supabase/types";

/** P-02: Available, Restricted and Total per raw material, with low-stock highlight. */
export default async function RawMaterialStockPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data } = await supabase.from("rm_stock_summary").select("*").order("raw_material_name");

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuProduction.rawMaterialStock")}</h1>
      <RawMaterialStockClient rows={(data ?? []) as RmStockSummary[]} />
    </div>
  );
}
