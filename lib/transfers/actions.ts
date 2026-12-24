"use server";

import { requireRole } from "@/lib/auth/require-role";
import {
  sendTransferSchema,
  confirmTransferReceiptSchema,
  addTransferFindingsSchema,
  decideTransferCaseSchema,
  type SendTransferFormValues,
  type ConfirmTransferReceiptFormValues,
  type AddTransferFindingsFormValues,
  type DecideTransferCaseFormValues,
} from "./validators";

type ActionResult<T = { ok: true }> = { error: string } | T;

/** P-12: send_transfer (0056). */
export async function sendTransfer(input: SendTransferFormValues): Promise<ActionResult<{ ok: true; id: string }>> {
  const parsed = sendTransferSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["production", "main_admin"]);
  const v = parsed.data;

  const { data, error } = await supabase.rpc("send_transfer", {
    p_lines: v.lines,
    p_vehicle_plate: v.vehicle_plate ?? null,
    p_dispatch_at: v.dispatch_at ?? null,
    p_note: v.note ?? null,
    p_backdate_reason: v.backdate_reason ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}

/** S-17: confirm_transfer_receipt (0056). Q13: exact match, or a count mismatch. */
export async function confirmTransferReceipt(input: ConfirmTransferReceiptFormValues): Promise<ActionResult> {
  const parsed = confirmTransferReceiptSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["seller", "main_admin"]);
  const v = parsed.data;

  const { error } = await supabase.rpc("confirm_transfer_receipt", {
    p_transfer_id: v.transfer_id,
    p_matches: v.matches,
    p_mismatch_note: v.mismatch_note ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true };
}

/** P-13: add_transfer_findings (0056). */
export async function addTransferFindings(input: AddTransferFindingsFormValues): Promise<ActionResult> {
  const parsed = addTransferFindingsSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["production", "main_admin"]);
  const v = parsed.data;

  const { error } = await supabase.rpc("add_transfer_findings", {
    p_transfer_case_id: v.transfer_case_id,
    p_findings: v.findings,
  });
  if (error) return { error: error.message };
  return { ok: true };
}

/** MM-29: decide_transfer_case (0056). Q13 (decided): cancel_and_return only. */
export async function decideTransferCase(input: DecideTransferCaseFormValues): Promise<ActionResult> {
  const parsed = decideTransferCaseSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["main_admin"]);
  const v = parsed.data;

  const { error } = await supabase.rpc("decide_transfer_case", {
    p_transfer_case_id: v.transfer_case_id,
    p_decision_reason: v.decision_reason,
  });
  if (error) return { error: error.message };
  return { ok: true };
}
