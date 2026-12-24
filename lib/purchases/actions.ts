"use server";

import { requireRole } from "@/lib/auth/require-role";
import { overrideReasonSchema } from "@/lib/shared/override-reason";
import {
  purchaseDraftSchema,
  rejectPurchaseSchema,
  rmReceiptSchema,
  proposeResolutionSchema,
  supplierReturnSchema,
  supplierPaymentSchema,
  closeDeliverySchema,
  type PurchaseDraftFormValues,
  type RmReceiptFormValues,
  type ProposeResolutionFormValues,
  type SupplierPaymentFormValues,
} from "./validators";

type ActionResult<T = { ok: true }> = { error: string } | T;

/** M-03/M-05: create a new draft, or edit an existing one while it is still a draft. */
export async function saveDraftPurchase(
  input: PurchaseDraftFormValues,
  id?: string,
  correctedFromPurchaseId?: string,
): Promise<ActionResult<{ ok: true; id: string }>> {
  const parsed = purchaseDraftSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase } = await requireRole(["management", "main_admin"]);
  const v = parsed.data;

  const { data, error } = await supabase.rpc("save_purchase_draft", {
    p_id: id ?? null,
    p_raw_material_id: v.raw_material_id,
    p_supplier_id: v.supplier_id,
    p_quantity_kg: v.quantity_kg,
    p_unit_price: v.unit_price,
    p_purchase_location: v.purchase_location ?? null,
    p_purchase_date: v.purchase_date ?? null,
    p_vehicle_plate: v.vehicle_plate ?? null,
    p_transport_fee: v.transport_fee ?? null,
    p_transport_fee_payee: v.transport_fee_payee ?? null,
    p_note: v.note ?? null,
    p_corrected_from_purchase_id: correctedFromPurchaseId ?? null,
    p_backdate_reason: v.backdate_reason ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}

/** M-06: submitting counts as the creator's own approval. */
export async function submitPurchase(purchaseId: string): Promise<ActionResult> {
  const { supabase } = await requireRole(["management", "main_admin"]);
  const { error } = await supabase.rpc("submit_purchase", { p_purchase_id: purchaseId });
  if (error) return { error: error.message };
  return { ok: true };
}

/** MM-04/M-04: approve; overrideReason is only honoured for an Admin override (own purchase). */
export async function approvePurchase(purchaseId: string, overrideReason?: string): Promise<ActionResult> {
  const parsed = overrideReasonSchema.safeParse(overrideReason ?? null);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase } = await requireRole(["management", "main_admin"]);
  const { error } = await supabase.rpc("approve_purchase", {
    p_purchase_id: purchaseId,
    p_override_reason: parsed.data ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true };
}

export async function rejectPurchase(purchaseId: string, reason: string): Promise<ActionResult> {
  const parsed = rejectPurchaseSchema.safeParse({ reason });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase } = await requireRole(["management", "main_admin"]);
  const { error } = await supabase.rpc("reject_purchase", { p_purchase_id: purchaseId, p_reason: parsed.data.reason });
  if (error) return { error: error.message };
  return { ok: true };
}

/** P-04: record a physical delivery against a purchase. */
export async function recordRmReceipt(input: RmReceiptFormValues): Promise<ActionResult<{ ok: true; id: string }>> {
  const parsed = rmReceiptSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase } = await requireRole(["production", "main_admin"]);
  const v = parsed.data;
  const { data, error } = await supabase.rpc("record_rm_receipt", {
    p_purchase_id: v.purchase_id,
    p_received_qty_kg: v.received_qty_kg,
    p_vehicle_plate: v.vehicle_plate ?? null,
    p_note: v.note ?? null,
    p_received_at: v.received_at ?? null,
    p_backdate_reason: v.backdate_reason ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}

/** "No more deliveries expected" on a short delivery -- User 4 proposes. */
export async function proposeCloseDelivery(purchaseId: string, reason: string): Promise<ActionResult> {
  const parsed = closeDeliverySchema.safeParse({ purchase_id: purchaseId, reason });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase } = await requireRole(["management", "main_admin"]);
  const { error } = await supabase.rpc("propose_close_purchase_delivery", {
    p_purchase_id: parsed.data.purchase_id,
    p_reason: parsed.data.reason,
  });
  if (error) return { error: error.message };
  return { ok: true };
}

/** User 5 finalises a short delivery. */
export async function closeDelivery(purchaseId: string, reason: string): Promise<ActionResult> {
  const parsed = closeDeliverySchema.safeParse({ purchase_id: purchaseId, reason });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase } = await requireRole(["main_admin"]);
  const { error } = await supabase.rpc("close_purchase_delivery", {
    p_purchase_id: parsed.data.purchase_id,
    p_reason: parsed.data.reason,
  });
  if (error) return { error: error.message };
  return { ok: true };
}

/** M-04: User 4 proposes a resolution for goods held under a rejected purchase. */
export async function proposeResolution(
  input: ProposeResolutionFormValues,
): Promise<ActionResult<{ ok: true; id: string }>> {
  const parsed = proposeResolutionSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase } = await requireRole(["management", "main_admin"]);
  const v = parsed.data;
  const { data, error } = await supabase.rpc("propose_resolution", {
    p_purchase_id: v.purchase_id,
    p_resolution_type: v.resolution_type,
    p_proposed_quantity_kg: v.proposed_quantity_kg,
    p_accepted_quantity_kg: v.accepted_quantity_kg ?? 0,
    p_corrected_purchase_id: v.corrected_purchase_id ?? null,
    p_reason: v.reason,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}

/** MM-04-equivalent: User 5 approves or rejects a proposed resolution.
 * approve_resolution (0148) requires an override reason whenever User 5
 * is also who proposed the resolution. */
export async function decideResolution(
  resolutionId: string,
  approve: boolean,
  decisionReason: string,
  overrideReason?: string,
): Promise<ActionResult> {
  if (!decisionReason?.trim()) return { error: "A reason is required." };
  const parsed = overrideReasonSchema.safeParse(overrideReason ?? null);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase } = await requireRole(["main_admin"]);
  const { error } = await supabase.rpc("approve_resolution", {
    p_resolution_id: resolutionId,
    p_approve: approve,
    p_decision_reason: decisionReason,
    p_override_reason: parsed.data ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true };
}

/** P-04 "Return to supplier" tab: only after an approved resolution. */
export async function recordSupplierReturn(input: {
  resolution_id: string;
  returned_qty_kg: number;
  vehicle_plate?: string | null;
  note?: string | null;
}): Promise<ActionResult<{ ok: true; id: string }>> {
  const parsed = supplierReturnSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase } = await requireRole(["production", "main_admin"]);
  const v = parsed.data;
  const { data, error } = await supabase.rpc("record_supplier_return", {
    p_resolution_id: v.resolution_id,
    p_returned_qty_kg: v.returned_qty_kg,
    p_vehicle_plate: v.vehicle_plate ?? null,
    p_note: v.note ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}

/** The "Record supplier payment" dialog -- User 5 only (Q3, decided and refined). */
export async function recordSupplierPayment(
  input: SupplierPaymentFormValues,
): Promise<ActionResult<{ ok: true; id: string }>> {
  const parsed = supplierPaymentSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase } = await requireRole(["main_admin"]);
  const v = parsed.data;
  const { data, error } = await supabase.rpc("record_supplier_payment", {
    p_purchase_id: v.purchase_id,
    p_amount: v.amount,
    p_reference: v.reference ?? null,
    p_note: v.note ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}
