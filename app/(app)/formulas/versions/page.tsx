import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { VersionsClient } from "./versions-client";
import type { Product, Formula, FormulaVersion, FormulaLine, RawMaterial, ProfileName } from "@/lib/supabase/types";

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
      // Formula (and every other non-main_admin/auditor role) has no RLS
      // select on profiles beyond its own row -- this narrow view is
      // id/full_name only, see 0138. Also avoids select(*)-ing every
      // column of every profile just to resolve "approved by" names.
      supabase.from("profile_names").select("*"),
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
        profiles={(profiles ?? []) as ProfileName[]}
      />
    </div>
  );
}
