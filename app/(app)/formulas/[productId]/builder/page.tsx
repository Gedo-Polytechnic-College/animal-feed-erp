import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { FormulaBuilderClient } from "./formula-builder-client";
import type { FormulaLine, RawMaterial, NutrientDefinition, IngredientNutrient, ProductNutrientTarget } from "@/lib/supabase/types";

/** F-06/F-07/F-08/F-09: add/remove ingredients, live validation, approve. */
export default async function FormulaBuilderPage({
  params,
  searchParams,
}: {
  params: Promise<{ productId: string }>;
  searchParams: Promise<{ version?: string }>;
}) {
  const { productId } = await params;
  const { version } = await searchParams;
  const supabase = await createClient();

  const { data: product } = await supabase.from("products").select("*").eq("id", productId).single();
  if (!product) notFound();

  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };

  // Phase 6 item 7: /formulas is in the Auditor's own menu for the
  // read-only list, but canAccessPath grants the whole /formulas/* subtree
  // -- the builder is the one write screen under it, so it gates itself.
  if (profile?.role === "auditor") redirect("/access-denied");

  const [{ data: rawMaterials }, { data: definitions }, { data: ingredientNutrients }, { data: targets }] = await Promise.all([
    supabase.from("raw_materials").select("*").eq("active", true).order("name"),
    supabase.from("nutrient_definitions").select("*").eq("active", true).order("display_order"),
    supabase.from("ingredient_nutrients").select("*"),
    supabase.from("product_nutrient_targets").select("*").eq("product_id", productId),
  ]);

  let draftVersionId = version ?? null;
  if (!draftVersionId) {
    const { data: formula } = await supabase.from("formulas").select("id").eq("product_id", productId).maybeSingle();
    if (formula) {
      const { data: draft } = await supabase
        .from("formula_versions")
        .select("id, state")
        .eq("formula_id", formula.id)
        .eq("state", "draft")
        .maybeSingle();
      draftVersionId = draft?.id ?? null;
    }
  }

  let existingLines: FormulaLine[] = [];
  if (draftVersionId) {
    const { data: versionRow } = await supabase.from("formula_versions").select("state").eq("id", draftVersionId).single();
    if (!versionRow || versionRow.state !== "draft") {
      draftVersionId = null; // not editable -- start a new draft instead
    } else {
      const { data: lines } = await supabase.from("formula_lines").select("*").eq("formula_version_id", draftVersionId);
      existingLines = (lines ?? []) as FormulaLine[];
    }
  }

  return (
    <FormulaBuilderClient
      productId={productId}
      productName={product.name}
      rawMaterials={(rawMaterials ?? []) as RawMaterial[]}
      formulaVersionId={draftVersionId}
      initialLines={existingLines}
      role={profile?.role ?? null}
      nutrientDefinitions={(definitions ?? []) as NutrientDefinition[]}
      ingredientNutrients={(ingredientNutrients ?? []) as IngredientNutrient[]}
      nutrientTargets={(targets ?? []) as ProductNutrientTarget[]}
    />
  );
}
