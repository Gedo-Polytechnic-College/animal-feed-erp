"use server";

import { requireRole } from "@/lib/auth/require-role";
import { saveBatchSchema, type SaveBatchFormValues } from "./validators";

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
    p_kan_daaku_used: v.kan_daaku_used,
    p_kan_waliiti_maku_used: v.kan_waliiti_maku_used,
    p_machine_note: v.machine_note ?? null,
    p_bags_shortfall_reason: v.bags_shortfall_reason ?? null,
    p_leftover_kg: v.leftover_kg,
    p_backdate_reason: v.backdate_reason ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}
