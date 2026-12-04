import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { CostAnalysisClient } from "./cost-analysis-client";
import type { Product, Formula, FormulaVersion, CostSnapshot, RawMaterialWac, RawMaterial } from "@/lib/supabase/types";

/**
 * F-11: the frozen cost per ingredient at approval (WAC primary, latest
 * purchase price for comparison), and today's current WAC for comparison.
 * Both are labelled "Pending confirmation" throughout (Q19-Q23 still open).
 * Production never reaches this page -- RLS blocks it outright either way.
 */
export default async function CostAnalysisPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: products }, { data: formulas }, { data: versions }, { data: rawMaterials }, { data: currentWac }] =
    await Promise.all([
      supabase.from("products").select("*").order("display_order"),
      supabase.from("formulas").select("*"),
      supabase.from("formula_versions").select("*").eq("state", "approved_latest"),
      supabase.from("raw_materials").select("*"),
      supabase.from("raw_material_wac").select("*"),
    ]);

  const versionIds = (versions ?? []).map((v) => v.id);
  const { data: snapshots } = versionIds.length
    ? await supabase.from("cost_snapshots").select("*").in("formula_version_id", versionIds)
    : { data: [] as CostSnapshot[] };

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuFormulaManager.costAnalysis")}</h1>
      <p className="text-sm text-foreground/60">{t("app.costsPendingConfirmationNote")}</p>
      <CostAnalysisClient
        products={(products ?? []) as Product[]}
        formulas={(formulas ?? []) as Formula[]}
        versions={(versions ?? []) as FormulaVersion[]}
        snapshots={(snapshots ?? []) as CostSnapshot[]}
        rawMaterials={(rawMaterials ?? []) as RawMaterial[]}
        currentWac={(currentWac ?? []) as RawMaterialWac[]}
      />
    </div>
  );
}
