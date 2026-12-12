"use server";

import { requireRole } from "@/lib/auth/require-role";
import { overrideReasonSchema } from "@/lib/shared/override-reason";
import {
  saveFormulaDraftSchema,
  ingredientNutrientsSchema,
  nutrientDefinitionSchema,
  productNutrientTargetsSchema,
  type SaveFormulaDraftFormValues,
  type IngredientNutrientsFormValues,
  type NutrientDefinitionFormValues,
  type ProductNutrientTargetsFormValues,
} from "./validators";

type ActionResult<T = { ok: true }> = { error: string } | T;

/**
 * F-06: create a new draft (no formula_version_id) or keep editing an
 * existing one. Lines are replaced wholesale each save -- RLS (0038) blocks
 * this entirely once the version is no longer a draft, for everyone.
 */
export async function saveFormulaDraft(
  input: SaveFormulaDraftFormValues,
): Promise<ActionResult<{ ok: true; formulaVersionId: string }>> {
  const parsed = saveFormulaDraftSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase, profile } = await requireRole(["formula", "main_admin"]);
  const v = parsed.data;

  const rawMaterialIds = v.lines.map((l) => l.raw_material_id);
  if (new Set(rawMaterialIds).size !== rawMaterialIds.length) {
    return { error: "Each ingredient can only appear once in a formula." };
  }

  let versionId = v.formula_version_id ?? null;

  if (versionId) {
    const { data: existing, error: existingError } = await supabase
      .from("formula_versions")
      .select("id, state")
      .eq("id", versionId)
      .single();
    if (existingError || !existing) return { error: "Formula version not found." };
    if (existing.state !== "draft") return { error: "Only a draft version can be edited." };
  } else {
    const { data: formula } = await supabase
      .from("formulas")
      .select("id")
      .eq("product_id", v.product_id)
      .maybeSingle();
    let formulaId = formula?.id ?? null;

    if (!formulaId) {
      const { data: created, error: createError } = await supabase
        .from("formulas")
        .insert({ product_id: v.product_id, created_by: profile.id })
        .select("id")
        .single();
      if (createError) return { error: createError.message };
      formulaId = created.id;
    }

    const { data: versions } = await supabase
      .from("formula_versions")
      .select("version_no")
      .eq("formula_id", formulaId)
      .order("version_no", { ascending: false })
      .limit(1);
    const nextVersionNo = (versions?.[0]?.version_no ?? 0) + 1;

    const { data: createdVersion, error: versionError } = await supabase
      .from("formula_versions")
      .insert({ formula_id: formulaId, version_no: nextVersionNo, state: "draft", created_by: profile.id })
      .select("id")
      .single();
    if (versionError) return { error: versionError.message };
    versionId = createdVersion.id;
  }

  const { error: deleteError } = await supabase.from("formula_lines").delete().eq("formula_version_id", versionId);
  if (deleteError) return { error: deleteError.message };

  const { error: insertError } = await supabase.from("formula_lines").insert(
    v.lines.map((l) => ({
      formula_version_id: versionId as string,
      raw_material_id: l.raw_material_id,
      inclusion_percent: l.inclusion_percent,
      created_by: profile.id,
    })),
  );
  if (insertError) return { error: insertError.message };

  await supabase.rpc("log_formula_audit", {
    p_action: "formula_draft_saved",
    p_record_id: versionId,
    p_after: { product_id: v.product_id, line_count: v.lines.length },
  });

  return { ok: true, formulaVersionId: versionId };
}

/** F-09: approve a draft version. overrideReason is honoured only for main_admin. */
export async function approveFormulaVersion(
  formulaVersionId: string,
  overrideReason?: string,
): Promise<ActionResult> {
  const parsed = overrideReasonSchema.safeParse(overrideReason ?? null);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase } = await requireRole(["formula", "main_admin"]);
  const { error } = await supabase.rpc("approve_version", {
    p_formula_version_id: formulaVersionId,
    p_override_reason: parsed.data ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true };
}

/** F-05: upsert nutrient values for one raw material; a blank clears that value. */
export async function saveIngredientNutrients(input: IngredientNutrientsFormValues): Promise<ActionResult> {
  const parsed = ingredientNutrientsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase, profile } = await requireRole(["formula", "main_admin"]);
  const v = parsed.data;

  const toUpsert = v.values.filter((x) => x.value !== null && x.value !== undefined) as {
    nutrient_code: string;
    value: number;
  }[];
  const toClear = v.values.filter((x) => x.value === null || x.value === undefined).map((x) => x.nutrient_code);

  if (toUpsert.length > 0) {
    const { error } = await supabase.from("ingredient_nutrients").upsert(
      toUpsert.map((x) => ({
        raw_material_id: v.raw_material_id,
        nutrient_code: x.nutrient_code,
        value: x.value,
        updated_by: profile.id,
        updated_at: new Date().toISOString(),
      })),
      { onConflict: "raw_material_id,nutrient_code" },
    );
    if (error) return { error: error.message };
  }

  if (toClear.length > 0) {
    const { error } = await supabase
      .from("ingredient_nutrients")
      .delete()
      .eq("raw_material_id", v.raw_material_id)
      .in("nutrient_code", toClear);
    if (error) return { error: error.message };
  }

  return { ok: true };
}

/** F-05/F-18: add a nutrient type to the configurable list (Q18). */
export async function createNutrientDefinition(input: NutrientDefinitionFormValues): Promise<ActionResult> {
  const parsed = nutrientDefinitionSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase, profile } = await requireRole(["formula", "main_admin"]);
  const v = parsed.data;

  const { data: existing } = await supabase
    .from("nutrient_definitions")
    .select("display_order")
    .order("display_order", { ascending: false })
    .limit(1);
  const nextOrder = v.display_order ?? (existing?.[0]?.display_order ?? 0) + 1;

  const { error } = await supabase
    .from("nutrient_definitions")
    .insert({ code: v.code, label_en: v.label_en, unit: v.unit, display_order: nextOrder, created_by: profile.id });
  if (error) return { error: error.message };
  return { ok: true };
}

/** Phase 7B item 3: upsert target ranges for one product; a blank
 * min and max together clears that nutrient's target. */
export async function saveProductNutrientTargets(input: ProductNutrientTargetsFormValues): Promise<ActionResult> {
  const parsed = productNutrientTargetsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase, profile } = await requireRole(["formula", "main_admin"]);
  const v = parsed.data;

  const toUpsert = v.values.filter((x) => x.min_value != null || x.max_value != null);
  const toClear = v.values.filter((x) => x.min_value == null && x.max_value == null).map((x) => x.nutrient_code);

  if (toUpsert.length > 0) {
    const { error } = await supabase.from("product_nutrient_targets").upsert(
      toUpsert.map((x) => ({
        product_id: v.product_id,
        nutrient_code: x.nutrient_code,
        min_value: x.min_value ?? null,
        max_value: x.max_value ?? null,
        updated_by: profile.id,
        updated_at: new Date().toISOString(),
      })),
      { onConflict: "product_id,nutrient_code" },
    );
    if (error) return { error: error.message };
  }

  if (toClear.length > 0) {
    const { error } = await supabase
      .from("product_nutrient_targets")
      .delete()
      .eq("product_id", v.product_id)
      .in("nutrient_code", toClear);
    if (error) return { error: error.message };
  }

  return { ok: true };
}
