import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { BatchScalingClient } from "./batch-scaling-client";
import type { Product, Formula, FormulaVersion, FormulaLine, RawMaterial } from "@/lib/supabase/types";

/** F-10: pick a product and bags planned, see the kg guide per ingredient. */
export default async function BatchScalingPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: products }, { data: formulas }, { data: versions }, { data: rawMaterials }] = await Promise.all([
    supabase.from("products").select("*").order("display_order"),
    supabase.from("formulas").select("*"),
    supabase.from("formula_versions").select("*").eq("state", "approved_latest"),
    supabase.from("raw_materials").select("*"),
  ]);

  const versionIds = (versions ?? []).map((v) => v.id);
  const { data: lines } = versionIds.length
    ? await supabase.from("formula_lines").select("*").in("formula_version_id", versionIds)
    : { data: [] as FormulaLine[] };

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuFormulaManager.batchScaling")}</h1>
      <BatchScalingClient
        products={(products ?? []) as Product[]}
        formulas={(formulas ?? []) as Formula[]}
        versions={(versions ?? []) as FormulaVersion[]}
        lines={(lines ?? []) as FormulaLine[]}
        rawMaterials={(rawMaterials ?? []) as RawMaterial[]}
      />
    </div>
  );
}
