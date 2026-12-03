"use server";

import { requireRole } from "@/lib/auth/require-role";
import { supplierSchema, type SupplierFormValues } from "./validators";

/** M-07: User 4 (management) or User 5 may add/edit suppliers. */
export async function createSupplier(
  input: SupplierFormValues,
): Promise<{ error: string } | { ok: true; id: string }> {
  const parsed = supplierSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { supabase, profile } = await requireRole(["management", "main_admin"]);

  const { data, error } = await supabase
    .from("suppliers")
    .insert({ ...parsed.data, created_by: profile.id })
    .select("id")
    .single();
  if (error) return { error: error.message };

  await supabase.rpc("write_audit_log", {
    p_action: "supplier_created",
    p_record_type: "suppliers",
    p_record_id: data.id,
    p_after: parsed.data,
  });

  return { ok: true, id: data.id };
}

export async function updateSupplier(
  id: string,
  input: SupplierFormValues,
): Promise<{ error: string } | { ok: true }> {
  const parsed = supplierSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { supabase } = await requireRole(["management", "main_admin"]);

  const { error } = await supabase.from("suppliers").update(parsed.data).eq("id", id);
  if (error) return { error: error.message };

  await supabase.rpc("write_audit_log", {
    p_action: "supplier_updated",
    p_record_type: "suppliers",
    p_record_id: id,
    p_after: parsed.data,
  });

  return { ok: true };
}

export async function setSupplierActive(
  id: string,
  active: boolean,
): Promise<{ error: string } | { ok: true }> {
  const { supabase } = await requireRole(["management", "main_admin"]);

  const { error } = await supabase.from("suppliers").update({ active }).eq("id", id);
  if (error) return { error: error.message };

  await supabase.rpc("write_audit_log", {
    p_action: active ? "supplier_activated" : "supplier_deactivated",
    p_record_type: "suppliers",
    p_record_id: id,
  });

  return { ok: true };
}
