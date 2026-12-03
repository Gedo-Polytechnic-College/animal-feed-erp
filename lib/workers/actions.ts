"use server";

import { requireRole } from "@/lib/auth/require-role";
import { workerSchema, type WorkerFormValues } from "./validators";

/** MM-09: User 5 only. */
export async function createWorker(
  input: WorkerFormValues,
): Promise<{ error: string } | { ok: true; id: string }> {
  const parsed = workerSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { supabase, profile } = await requireRole(["main_admin"]);

  const { data, error } = await supabase
    .from("workers")
    .insert({ ...parsed.data, created_by: profile.id })
    .select("id")
    .single();
  if (error) return { error: error.message };

  await supabase.rpc("write_audit_log", {
    p_action: "worker_created",
    p_record_type: "workers",
    p_record_id: data.id,
    p_after: parsed.data,
  });

  return { ok: true, id: data.id };
}

export async function updateWorker(
  id: string,
  input: WorkerFormValues,
): Promise<{ error: string } | { ok: true }> {
  const parsed = workerSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { supabase } = await requireRole(["main_admin"]);

  const { error } = await supabase.from("workers").update(parsed.data).eq("id", id);
  if (error) return { error: error.message };

  await supabase.rpc("write_audit_log", {
    p_action: "worker_updated",
    p_record_type: "workers",
    p_record_id: id,
    p_after: parsed.data,
  });

  return { ok: true };
}

export async function setWorkerActive(
  id: string,
  active: boolean,
): Promise<{ error: string } | { ok: true }> {
  const { supabase } = await requireRole(["main_admin"]);

  const { error } = await supabase.from("workers").update({ active }).eq("id", id);
  if (error) return { error: error.message };

  await supabase.rpc("write_audit_log", {
    p_action: active ? "worker_activated" : "worker_deactivated",
    p_record_type: "workers",
    p_record_id: id,
  });

  return { ok: true };
}
