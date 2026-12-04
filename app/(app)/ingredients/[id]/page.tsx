import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { IngredientForm } from "../ingredient-form";
import type { RawMaterial, RawMaterialWac, NutrientDefinition, IngredientNutrient } from "@/lib/supabase/types";

export default async function EditIngredientPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: rawMaterial }, { data: wac }, { data: definitions }, { data: nutrients }] = await Promise.all([
    supabase.from("raw_materials").select("*").eq("id", id).single(),
    supabase.from("raw_material_wac").select("*").eq("raw_material_id", id).maybeSingle(),
    supabase.from("nutrient_definitions").select("*").eq("active", true).order("display_order"),
    supabase.from("ingredient_nutrients").select("*").eq("raw_material_id", id),
  ]);

  if (!rawMaterial) notFound();

  return (
    <IngredientForm
      rawMaterial={rawMaterial as RawMaterial}
      wac={wac as RawMaterialWac | null}
      definitions={(definitions ?? []) as NutrientDefinition[]}
      nutrients={(nutrients ?? []) as IngredientNutrient[]}
    />
  );
}
