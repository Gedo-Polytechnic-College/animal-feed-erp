"use server";

import { requireRole } from "@/lib/auth/require-role";
import { productSchema, type ProductFormValues } from "./validators";

type ActionResult<T = { ok: true }> = { error: string } | T;

/** Phase 7B item 1: create_product (0133). Main Admin only -- never a
 * plain RLS insert, since classification needs the function's own
 * cross-table validation (breed/stage must belong to the chosen animal
 * category). */
export async function createProduct(input: ProductFormValues): Promise<ActionResult<{ ok: true; id: string }>> {
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["main_admin"]);
  const v = parsed.data;

  const { data, error } = await supabase.rpc("create_product", {
    p_name: v.name,
    p_description_key: v.description_key,
    p_pack_kg: v.pack_kg,
    p_animal_category_code: v.animal_category_code,
    p_animal_breed_type_code: v.animal_breed_type_code || null,
    p_animal_stage_code: v.animal_stage_code || null,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}

/** update_product (0133): rejects a pack_kg change once the product
 * already has a recorded batch -- surfaced here as a plain error message. */
export async function updateProduct(id: string, input: ProductFormValues): Promise<ActionResult> {
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["main_admin"]);
  const v = parsed.data;

  const { error } = await supabase.rpc("update_product", {
    p_product_id: id,
    p_name: v.name,
    p_description_key: v.description_key,
    p_pack_kg: v.pack_kg,
    p_animal_category_code: v.animal_category_code,
    p_animal_breed_type_code: v.animal_breed_type_code || null,
    p_animal_stage_code: v.animal_stage_code || null,
  });
  if (error) return { error: error.message };
  return { ok: true };
}

/** set_product_active (0133): deactivate/activate -- a product is never deleted. */
export async function setProductActive(id: string, active: boolean): Promise<ActionResult> {
  const { supabase } = await requireRole(["main_admin"]);
  const { error } = await supabase.rpc("set_product_active", { p_product_id: id, p_active: active });
  if (error) return { error: error.message };
  return { ok: true };
}
