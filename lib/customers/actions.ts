"use server";

import { requireRole } from "@/lib/auth/require-role";
import { customerSchema, type CustomerFormValues } from "./validators";

/** S-06: User 1 (seller) or User 5 may add/edit customers. */
export async function createCustomer(
  input: CustomerFormValues,
): Promise<{ error: string } | { ok: true; id: string }> {
  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { supabase, profile } = await requireRole(["seller", "main_admin"]);

  const { data, error } = await supabase
    .from("customers")
    .insert({ ...parsed.data, created_by: profile.id })
    .select("id")
    .single();
  if (error) return { error: error.message };

  await supabase.rpc("write_audit_log", {
    p_action: "customer_created",
    p_record_type: "customers",
    p_record_id: data.id,
    p_after: parsed.data,
  });

  return { ok: true, id: data.id };
}

export async function updateCustomer(
  id: string,
  input: CustomerFormValues,
): Promise<{ error: string } | { ok: true }> {
  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { supabase } = await requireRole(["seller", "main_admin"]);

  const { error } = await supabase.from("customers").update(parsed.data).eq("id", id);
  if (error) return { error: error.message };

  await supabase.rpc("write_audit_log", {
    p_action: "customer_updated",
    p_record_type: "customers",
    p_record_id: id,
    p_after: parsed.data,
  });

  return { ok: true };
}

export async function setCustomerActive(
  id: string,
  active: boolean,
): Promise<{ error: string } | { ok: true }> {
  const { supabase } = await requireRole(["seller", "main_admin"]);

  const { error } = await supabase.from("customers").update({ active }).eq("id", id);
  if (error) return { error: error.message };

  await supabase.rpc("write_audit_log", {
    p_action: active ? "customer_activated" : "customer_deactivated",
    p_record_type: "customers",
    p_record_id: id,
  });

  return { ok: true };
}

/** S-06: duplicate phone shows a warning, never blocks the save. */
export async function findCustomersByPhone(
  phone: string,
  excludeId?: string,
): Promise<{ id: string; name: string }[]> {
  const { supabase } = await requireRole(["seller", "main_admin"]);

  let query = supabase.from("customers").select("id, name").eq("phone", phone.trim());
  if (excludeId) {
    query = query.neq("id", excludeId);
  }
  const { data } = await query;
  return data ?? [];
}
