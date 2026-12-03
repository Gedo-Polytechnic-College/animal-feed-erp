import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { IngredientsListClient } from "./ingredients-list-client";
import type { RawMaterial } from "@/lib/supabase/types";

/** F-04: User 3 (Formula Manager) and User 5. Prices read-only (Phase 2 adds purchases). */
export default async function IngredientLibraryPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: rawMaterials } = await supabase
    .from("raw_materials")
    .select("*")
    .order("name");

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuFormulaManager.ingredientLibrary")}</h1>
      <IngredientsListClient rawMaterials={(rawMaterials ?? []) as RawMaterial[]} />
    </div>
  );
}
