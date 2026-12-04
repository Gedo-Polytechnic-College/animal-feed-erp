import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { ProductPickerClient } from "../product-picker-client";
import type { Product } from "@/lib/supabase/types";

/** Entry point for the Formula Builder nav item -- pick a product, then build. */
export default async function FormulaBuilderEntryPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: products } = await supabase.from("products").select("*").order("display_order");

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuFormulaManager.formulaBuilder")}</h1>
      <ProductPickerClient products={(products ?? []) as Product[]} hrefTemplate="/formulas/:id/builder" />
    </div>
  );
}
