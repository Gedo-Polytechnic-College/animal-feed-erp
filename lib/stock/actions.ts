"use server";

import { requireRole } from "@/lib/auth/require-role";
import type { FgLocation, RmBucket } from "@/lib/supabase/types";

/**
 * Thin, role-checked wrappers around the record_opening_stock event
 * function (0018_opening_stock_function.sql). No screen calls these yet
 * -- Q21's real figures aren't known -- but they're ready for whenever
 * Main Management has them, and the role check matches the database's
 * own check inside the function.
 */
export async function recordRawMaterialOpeningStock(
  rawMaterialId: string,
  bucket: RmBucket,
  quantity: number,
  note?: string,
): Promise<{ error: string } | { ok: true; movementId: string }> {
  const { supabase } = await requireRole(["main_admin"]);

  const { data, error } = await supabase.rpc("record_opening_stock", {
    p_ledger: "raw_material",
    p_raw_material_id: rawMaterialId,
    p_bucket: bucket,
    p_quantity: quantity,
    p_note: note ?? null,
  });
  if (error) return { error: error.message };

  return { ok: true, movementId: data as string };
}

export async function recordFinishedGoodOpeningStock(
  productId: string,
  location: FgLocation,
  quantity: number,
  note?: string,
): Promise<{ error: string } | { ok: true; movementId: string }> {
  const { supabase } = await requireRole(["main_admin"]);

  const { data, error } = await supabase.rpc("record_opening_stock", {
    p_ledger: "finished_good",
    p_product_id: productId,
    p_location: location,
    p_quantity: quantity,
    p_note: note ?? null,
  });
  if (error) return { error: error.message };

  return { ok: true, movementId: data as string };
}
