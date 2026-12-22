"use server";

import { requireRole } from "@/lib/auth/require-role";
import {
  requestStockAdjustmentSchema,
  approveAdjustmentSchema,
  type RequestStockAdjustmentFormValues,
  type ApproveAdjustmentFormValues,
} from "./validators";

type ActionResult<T = { ok: true }> = { error: string } | T;

/** P-19, Q11: request_stock_adjustment (0061). Production requests a
 * raw-material or production-area count; the Seller requests a
 * seller-warehouse count -- request_stock_adjustment enforces which. */
export async function requestStockAdjustment(
  input: RequestStockAdjustmentFormValues,
): Promise<ActionResult<{ ok: true; id: string }>> {
  const parsed = requestStockAdjustmentSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["production", "seller", "main_admin"]);
  const v = parsed.data;

  const { data, error } = await supabase.rpc("request_stock_adjustment", {
    p_item_type: v.item_type,
    p_counted_quantity: v.counted_quantity,
    p_unit: v.unit,
    p_reason: v.reason,
    p_count_note: v.count_note,
    p_raw_material_id: v.raw_material_id ?? null,
    p_product_id: v.product_id ?? null,
    p_location: v.location ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}

/** MM-29: approve_adjustment (0061). Only User 5 decides. */
export async function approveAdjustment(input: ApproveAdjustmentFormValues): Promise<ActionResult> {
  const parsed = approveAdjustmentSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["main_admin"]);
  const v = parsed.data;

  const { error } = await supabase.rpc("approve_adjustment", {
    p_adjustment_id: v.adjustment_id,
    p_approved: v.approved,
    p_decision_reason: v.decision_reason,
    p_override_reason: v.override_reason ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true };
}
