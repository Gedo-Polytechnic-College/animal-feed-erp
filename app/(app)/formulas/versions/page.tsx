import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { VersionsClient } from "./versions-client";
import type { Product, Formula, FormulaVersion, FormulaLine, RawMaterial, Profile } from "@/lib/supabase/types";

/** F-14/F-15: every version of every formula, with a simple two-version compare. */
export default async function VersionsPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: products }, { data: formulas }, { data: versions }, { data: rawMaterials }, { data: profiles }] =
    await Promise.all([
      supabase.from("products").select("*").order("display_order"),
      supabase.from("formulas").select("*"),
      supabase.from("formula_versions").select("*").order("version_no"),
      supabase.from("raw_materials").select("*"),
      supabase.from("profiles").select("*"),
    ]);

  const versionIds = (versions ?? []).map((v) => v.id);
  const { data: lines } = versionIds.length
    ? await supabase.from("formula_lines").select("*").in("formula_version_id", versionIds)
    : { data: [] as FormulaLine[] };

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuFormulaManager.versionHistory")}</h1>
      <VersionsClient
        products={(products ?? []) as Product[]}
        formulas={(formulas ?? []) as Formula[]}
        versions={(versions ?? []) as FormulaVersion[]}
        lines={(lines ?? []) as FormulaLine[]}
        rawMaterials={(rawMaterials ?? []) as RawMaterial[]}
        profiles={(profiles ?? []) as Profile[]}
      />
    </div>
  );
}
