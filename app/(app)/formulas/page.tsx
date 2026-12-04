import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { FormulasListClient } from "./formulas-list-client";
import type { Product, Formula, FormulaVersion } from "@/lib/supabase/types";

/** F-02: every product, with its formula's current state at a glance. */
export default async function FormulasPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: products }, { data: formulas }, { data: versions }] = await Promise.all([
    supabase.from("products").select("*").order("display_order"),
    supabase.from("formulas").select("*"),
    supabase.from("formula_versions").select("*"),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuFormulaManager.productFormulaList")}</h1>
      <FormulasListClient
        products={(products ?? []) as Product[]}
        formulas={(formulas ?? []) as Formula[]}
        versions={(versions ?? []) as FormulaVersion[]}
      />
    </div>
  );
}
