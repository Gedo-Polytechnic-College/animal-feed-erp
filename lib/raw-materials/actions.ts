"use server";

import { requireRole } from "@/lib/auth/require-role";
import { rawMaterialSchema, type RawMaterialFormValues } from "./validators";

/** F-05. Q5 decided: User 3 (Formula Manager) or User 5 may add/edit. */
export async function createRawMaterial(
  input: RawMaterialFormValues,
): Promise<{ error: string } | { ok: true; id: string }> {
  const parsed = rawMaterialSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { supabase, profile } = await requireRole(["formula", "main_admin"]);

  const { data, error } = await supabase
    .from("raw_materials")
    .insert({ ...parsed.data, created_by: profile.id })
    .select("id")
    .single();
  if (error) return { error: error.message };

  await supabase.rpc("write_audit_log", {
    p_action: "raw_material_created",
    p_record_type: "raw_materials",
    p_record_id: data.id,
    p_after: parsed.data,
  });

  return { ok: true, id: data.id };
}

export async function updateRawMaterial(
  id: string,
  input: RawMaterialFormValues,
): Promise<{ error: string } | { ok: true }> {
  const parsed = rawMaterialSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { supabase } = await requireRole(["formula", "main_admin"]);

  const { error } = await supabase.from("raw_materials").update(parsed.data).eq("id", id);
  if (error) return { error: error.message };

  await supabase.rpc("write_audit_log", {
    p_action: "raw_material_updated",
    p_record_type: "raw_materials",
    p_record_id: id,
    p_after: parsed.data,
  });

  return { ok: true };
}

export async function setRawMaterialActive(
  id: string,
  active: boolean,
): Promise<{ error: string } | { ok: true }> {
  const { supabase } = await requireRole(["formula", "main_admin"]);

  const { error } = await supabase.from("raw_materials").update({ active }).eq("id", id);
  if (error) return { error: error.message };

  await supabase.rpc("write_audit_log", {
    p_action: active ? "raw_material_activated" : "raw_material_deactivated",
    p_record_type: "raw_materials",
    p_record_id: id,
  });

  return { ok: true };
}
