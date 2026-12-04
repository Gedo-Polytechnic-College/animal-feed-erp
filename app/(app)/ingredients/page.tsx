import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { IngredientsListClient } from "./ingredients-list-client";
import type { RawMaterial, RawMaterialWac } from "@/lib/supabase/types";

/** F-04: User 3 (Formula Manager) and User 5. WAC/latest price come from
 * approved purchases now (Phase 3) -- "Pending" only means no purchase yet. */
export default async function IngredientLibraryPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const [{ data: rawMaterials }, { data: wac }] = await Promise.all([
    supabase.from("raw_materials").select("*").order("name"),
    supabase.from("raw_material_wac").select("*"),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuFormulaManager.ingredientLibrary")}</h1>
      <IngredientsListClient rawMaterials={(rawMaterials ?? []) as RawMaterial[]} wac={(wac ?? []) as RawMaterialWac[]} />
    </div>
  );
}
