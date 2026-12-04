"use server";

import { requireRole } from "@/lib/auth/require-role";
import { saveBatchSchema, decideBatchVarianceSchema, type SaveBatchFormValues } from "./validators";

type ActionResult<T = { ok: true }> = { error: string } | T;

/** P-06: record a production batch (save_batch, 0045). */
export async function saveBatch(input: SaveBatchFormValues): Promise<ActionResult<{ ok: true; id: string }>> {
  const parsed = saveBatchSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase } = await requireRole(["production", "main_admin"]);
  const v = parsed.data;

  const { data, error } = await supabase.rpc("save_batch", {
    p_product_id: v.product_id,
    p_batch_date: v.batch_date ?? null,
    p_bags_planned: v.bags_planned,
    p_lines: v.lines,
    p_bags_produced: v.bags_produced,
    p_worker_ids: v.worker_ids,
    p_kan_daaku_used: v.kan_daaku_used,
    p_kan_waliiti_maku_used: v.kan_waliiti_maku_used,
    p_machine_note: v.machine_note ?? null,
    p_bags_shortfall_reason: v.bags_shortfall_reason ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}

/** Q14: User 5 only -- approve_batch_variance (0046). */
export async function decideBatchVariance(
  batchId: string,
  approved: boolean,
  comment: string,
): Promise<ActionResult> {
  const parsed = decideBatchVarianceSchema.safeParse({ batch_id: batchId, approved, comment });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase } = await requireRole(["main_admin"]);
  const { error } = await supabase.rpc("approve_batch_variance", {
    p_batch_id: parsed.data.batch_id,
    p_approved: parsed.data.approved,
    p_comment: parsed.data.comment,
  });
  if (error) return { error: error.message };
  return { ok: true };
}
