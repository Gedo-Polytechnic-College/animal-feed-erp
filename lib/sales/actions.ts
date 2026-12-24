"use server";

import { requireRole } from "@/lib/auth/require-role";
import {
  saveSaleSchema,
  receivePaymentSchema,
  requestVoidSchema,
  decideVoidSchema,
  recordPhysicalReturnSchema,
  verifyReturnSchema,
  recordRefundSchema,
  type SaveSaleFormValues,
  type ReceivePaymentFormValues,
  type RequestVoidFormValues,
  type DecideVoidFormValues,
  type RecordPhysicalReturnFormValues,
  type VerifyReturnFormValues,
  type RecordRefundFormValues,
} from "./validators";

type ActionResult<T = { ok: true }> = { error: string } | T;

/** S-02: save_sale (0058). Q6: price copied server-side. Q7: transport
 * fee never joins the sale total. Q8: bank transfer needs a reference. */
export async function saveSale(input: SaveSaleFormValues): Promise<ActionResult<{ ok: true; id: string }>> {
  const parsed = saveSaleSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["seller", "main_admin"]);
  const v = parsed.data;

  const { data, error } = await supabase.rpc("save_sale", {
    p_customer_id: v.customer_id,
    p_lines: v.lines,
    p_payment_type: v.payment_type,
    p_sale_date: v.sale_date ?? null,
    p_amount_received: v.amount_received ?? null,
    p_payment_method: v.payment_method ?? null,
    p_payment_reference: v.payment_reference ?? null,
    p_delivery_destination: v.has_delivery ? v.delivery_destination ?? null : null,
    p_delivery_vehicle_plate: v.has_delivery ? v.delivery_vehicle_plate ?? null : null,
    p_delivery_driver_name: v.has_delivery ? v.delivery_driver_name ?? null : null,
    p_delivery_driver_phone: v.has_delivery ? v.delivery_driver_phone ?? null : null,
    p_delivery_date: v.has_delivery ? v.delivery_date ?? null : null,
    p_delivery_note: v.has_delivery ? v.delivery_note ?? null : null,
    p_driver_paid_by: v.has_delivery ? v.driver_paid_by ?? null : null,
    p_direct_payment_note: v.has_delivery ? v.direct_payment_note ?? null : null,
    p_transport_fee_amount: v.has_delivery ? v.transport_fee_amount ?? null : null,
    p_transport_fee_method: v.has_delivery ? v.transport_fee_method ?? null : null,
    p_transport_fee_reference: v.has_delivery ? v.transport_fee_reference ?? null : null,
    p_gov_receipt_no: v.gov_receipt_no,
    p_backdate_reason: v.backdate_reason ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}

/** S-09/S-10: receive_payment (0059). A repayment is checked only
 * against the one sale it is recorded against. */
export async function receivePayment(input: ReceivePaymentFormValues): Promise<ActionResult<{ ok: true; id: string }>> {
  const parsed = receivePaymentSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["seller", "main_admin"]);
  const v = parsed.data;

  const { data, error } = await supabase.rpc("receive_payment", {
    p_sale_id: v.sale_id,
    p_amount: v.amount,
    p_method: v.method,
    p_reference: v.reference ?? null,
    p_note: v.note ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}

/** S-03/S-04: request_void (0060). Q12. */
export async function requestVoid(input: RequestVoidFormValues): Promise<ActionResult<{ ok: true; id: string }>> {
  const parsed = requestVoidSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["seller", "main_admin"]);
  const v = parsed.data;

  const { data, error } = await supabase.rpc("request_void", {
    p_sale_id: v.sale_id,
    p_reason: v.reason,
    p_bags_handed_over: v.bags_handed_over,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}

/** MM-29: decide_void (0060). Q12: only User 5 decides. */
export async function decideVoid(input: DecideVoidFormValues): Promise<ActionResult> {
  const parsed = decideVoidSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["main_admin"]);
  const v = parsed.data;

  const { error } = await supabase.rpc("decide_void", {
    p_void_request_id: v.void_request_id,
    p_approved: v.approved,
    p_decision_reason: v.decision_reason,
    p_override_reason: v.override_reason ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true };
}

/** S-04: record_physical_return (0060). Q12: split fit-for-resale vs damaged. */
export async function recordPhysicalReturn(
  input: RecordPhysicalReturnFormValues,
): Promise<ActionResult<{ ok: true; id: string }>> {
  const parsed = recordPhysicalReturnSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["seller", "main_admin"]);
  const v = parsed.data;

  const { data, error } = await supabase.rpc("record_physical_return", {
    p_void_request_id: v.void_request_id,
    p_bags_returned: v.bags_returned,
    p_condition: v.condition,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}

/** MM-29: verify_return (0060). Q12: only User 5 verifies. */
export async function verifyReturn(input: VerifyReturnFormValues): Promise<ActionResult> {
  const parsed = verifyReturnSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["main_admin"]);
  const v = parsed.data;

  const { error } = await supabase.rpc("verify_return", { p_return_id: v.return_id });
  if (error) return { error: error.message };
  return { ok: true };
}

/** MM-29: record_refund (0060). Q12: only User 5, never above the amount received. */
export async function recordRefund(input: RecordRefundFormValues): Promise<ActionResult<{ ok: true; id: string }>> {
  const parsed = recordRefundSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["main_admin"]);
  const v = parsed.data;

  const { data, error } = await supabase.rpc("record_refund", {
    p_void_request_id: v.void_request_id,
    p_amount: v.amount,
    p_method: v.method,
    p_reference: v.reference ?? null,
    p_note: v.note ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}
