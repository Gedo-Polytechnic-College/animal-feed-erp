"use server";

import { requireRole } from "@/lib/auth/require-role";
import type { FgLocation, RmBucket } from "@/lib/supabase/types";

/**
 * Thin, role-checked wrappers around the record_opening_stock event
 * function (0018_opening_stock_function.sql, extended by
 * 0064_opening_stock_once_and_formula_stock_read.sql). Called by
 * app/(app)/main-management/opening-stock. The role check matches the
 * database's own check inside the function; the reason is required at
 * both layers, and the database also rejects a second call for the
 * same material/bucket or product/location (one-time-only).
 */
export async function recordRawMaterialOpeningStock(
  rawMaterialId: string,
  bucket: RmBucket,
  quantity: number,
  note: string,
  unitCost: number | null = null,
): Promise<{ error: string } | { ok: true; movementId: string }> {
  const { supabase } = await requireRole(["main_admin"]);

  const { data, error } = await supabase.rpc("record_opening_stock", {
    p_ledger: "raw_material",
    p_raw_material_id: rawMaterialId,
    p_bucket: bucket,
    p_quantity: quantity,
    p_note: note,
    p_unit_cost: unitCost,
  });
  if (error) return { error: error.message };

  return { ok: true, movementId: data as string };
}

export async function recordFinishedGoodOpeningStock(
  productId: string,
  location: FgLocation,
  quantity: number,
  note: string,
  fgUnitCost: number | null = null,
): Promise<{ error: string } | { ok: true; movementId: string }> {
  const { supabase } = await requireRole(["main_admin"]);

  const { data, error } = await supabase.rpc("record_opening_stock", {
    p_ledger: "finished_good",
    p_product_id: productId,
    p_location: location,
    p_quantity: quantity,
    p_note: note,
    p_fg_unit_cost: fgUnitCost,
  });
  if (error) return { error: error.message };

  return { ok: true, movementId: data as string };
}

/** Phase 4.2 item 2: set_minimum_stock_level (0066). Main Admin only. */
export async function setMinimumStockLevel(
  entityType: "raw_material" | "product",
  entityId: string,
  minimum: number | null,
): Promise<{ error: string } | { ok: true }> {
  const { supabase } = await requireRole(["main_admin"]);

  const { error } = await supabase.rpc("set_minimum_stock_level", {
    p_entity_type: entityType,
    p_entity_id: entityId,
    p_minimum: minimum,
  });
  if (error) return { error: error.message };

  return { ok: true };
}

/**
 * docs/proposals/wastage-units.md: the kg-per-bag conversion factor
 * used by the Wastage/Stock Adjustment unit selector for a raw
 * material (products.pack_kg already serves the same role for
 * finished goods, editable on the products screen). Main Admin only,
 * same restriction as setMinimumStockLevel. Never touches any
 * existing wastage_records/stock_adjustments row -- those already
 * froze their own converted quantity at request time.
 */
export async function setRawMaterialBagWeight(
  rawMaterialId: string,
  bagWeightKg: number,
): Promise<{ error: string } | { ok: true }> {
  const { supabase } = await requireRole(["main_admin"]);

  const { error } = await supabase.rpc("set_raw_material_bag_weight", {
    p_raw_material_id: rawMaterialId,
    p_bag_weight_kg: bagWeightKg,
  });
  if (error) return { error: error.message };

  return { ok: true };
}
