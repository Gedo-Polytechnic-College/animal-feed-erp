import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { NutritionClient } from "./nutrition-client";
import type { RawMaterial, NutrientDefinition, IngredientNutrient } from "@/lib/supabase/types";

/** F-12: per-ingredient nutrient values (Q18) -- the list stays configurable. */
export default async function NutritionPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };
  const canEditNutrition = profile?.role === "formula" || profile?.role === "main_admin";

  const [{ data: rawMaterials }, { data: definitions }, { data: values }] = await Promise.all([
    supabase.from("raw_materials").select("*").order("name"),
    supabase.from("nutrient_definitions").select("*").eq("active", true).order("display_order"),
    supabase.from("ingredient_nutrients").select("*"),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuFormulaManager.nutritionalAnalysis")}</h1>
      <NutritionClient
        rawMaterials={(rawMaterials ?? []) as RawMaterial[]}
        definitions={(definitions ?? []) as NutrientDefinition[]}
        values={(values ?? []) as IngredientNutrient[]}
        canEdit={canEditNutrition}
      />
    </div>
  );
}
