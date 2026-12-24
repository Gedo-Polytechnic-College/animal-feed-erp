"use server";

import { requireRole } from "@/lib/auth/require-role";
import {
  requestWastageSchema,
  decideWastageSchema,
  type RequestWastageFormValues,
  type DecideWastageFormValues,
} from "./validators";

type ActionResult<T = { ok: true }> = { error: string } | T;

/** Phase 7A item 4: request_wastage (0128). Production requests a
 * raw-material or production-area write-off; the Seller requests a
 * seller-warehouse write-off -- request_wastage enforces which. */
export async function requestWastage(input: RequestWastageFormValues): Promise<ActionResult<{ ok: true; id: string }>> {
  const parsed = requestWastageSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["production", "seller", "main_admin"]);
  const v = parsed.data;

  const { data, error } = await supabase.rpc("request_wastage", {
    p_item_type: v.item_type,
    p_quantity: v.quantity,
    p_unit: v.unit,
    p_reason: v.reason,
    p_note: v.note ?? null,
    p_raw_material_id: v.raw_material_id ?? null,
    p_product_id: v.product_id ?? null,
    p_location: v.location ?? null,
    p_wastage_date: v.wastage_date ?? null,
    p_backdate_reason: v.backdate_reason ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}

/** Phase 7A item 4: decide_wastage (0128). Only Main Admin decides. */
export async function decideWastage(input: DecideWastageFormValues): Promise<ActionResult> {
  const parsed = decideWastageSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["main_admin"]);
  const v = parsed.data;

  const { error } = await supabase.rpc("decide_wastage", {
    p_wastage_id: v.wastage_id,
    p_approved: v.approved,
    p_decision_reason: v.decision_reason,
    p_override_reason: v.override_reason ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true };
}
