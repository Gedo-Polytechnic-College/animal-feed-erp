"use server";

import { requireRole } from "@/lib/auth/require-role";

/**
 * Thin, role-checked wrappers around the Phase 5B-1 ledger functions
 * (0110-0114), mirroring lib/stock/actions.ts's pattern. The role
 * check matches each function's own check inside the database.
 */
export async function recordCommissionPayment(
  beneficiaryType: "worker" | "profile",
  beneficiaryId: string,
  amount: number,
  periodStart: string,
  periodEnd: string,
  method: "cash" | "bank_transfer",
  reference: string | null = null,
  note: string | null = null,
): Promise<{ error: string } | { ok: true; paymentId: string }> {
  const { supabase } = await requireRole(["main_admin"]);

  const { data, error } = await supabase.rpc("record_commission_payment", {
    p_beneficiary_type: beneficiaryType,
    p_beneficiary_id: beneficiaryId,
    p_amount: amount,
    p_period_start: periodStart,
    p_period_end: periodEnd,
    p_method: method,
    p_reference: reference,
    p_note: note,
  });
  if (error) return { error: error.message };

  return { ok: true, paymentId: data as string };
}

export async function recordExpense(
  category: "electricity_water" | "rent" | "machine_maintenance" | "fuel_transport",
  amount: number,
  expenseDate: string,
  method: "cash" | "bank_transfer",
  reference: string | null = null,
  description: string | null = null,
): Promise<{ error: string } | { ok: true; expenseId: string }> {
  const { supabase } = await requireRole(["main_admin"]);

  const { data, error } = await supabase.rpc("record_expense", {
    p_category: category,
    p_amount: amount,
    p_expense_date: expenseDate,
    p_method: method,
    p_reference: reference,
    p_description: description,
  });
  if (error) return { error: error.message };

  return { ok: true, expenseId: data as string };
}

export async function recordCapitalMovement(
  movementType: "contribution" | "withdrawal" | "loan",
  amount: number,
  movementDate: string,
  note: string | null = null,
): Promise<{ error: string } | { ok: true; movementId: string }> {
  const { supabase } = await requireRole(["main_admin"]);

  const { data, error } = await supabase.rpc("record_capital_movement", {
    p_movement_type: movementType,
    p_amount: amount,
    p_movement_date: movementDate,
    p_note: note,
  });
  if (error) return { error: error.message };

  return { ok: true, movementId: data as string };
}

export async function recordOpeningBalance(
  lineItem: string,
  amount: number,
  asOfDate: string,
  note: string | null = null,
): Promise<{ error: string } | { ok: true; balanceId: string }> {
  const { supabase } = await requireRole(["main_admin"]);

  const { data, error } = await supabase.rpc("record_opening_balance", {
    p_line_item: lineItem,
    p_amount: amount,
    p_as_of_date: asOfDate,
    p_note: note,
  });
  if (error) return { error: error.message };

  return { ok: true, balanceId: data as string };
}
