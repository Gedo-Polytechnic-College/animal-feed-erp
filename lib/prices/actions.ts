"use server";

import { requireRole } from "@/lib/auth/require-role";
import {
  proposePriceSchema,
  decidePriceProposalSchema,
  type ProposePriceFormValues,
  type DecidePriceProposalFormValues,
} from "./validators";
import type { ActivePrice } from "@/lib/supabase/types";

type ActionResult<T = { ok: true }> = { error: string } | T;

/** M-09: propose_price (0057). */
export async function proposePrice(input: ProposePriceFormValues): Promise<ActionResult<{ ok: true; id: string }>> {
  const parsed = proposePriceSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["management", "main_admin"]);
  const v = parsed.data;

  const { data, error } = await supabase.rpc("propose_price", {
    p_product_id: v.product_id,
    p_price_per_bag: v.price_per_bag,
    p_reason: v.reason,
    p_customer_id: v.customer_id ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}

/** M-08/MM-06: decide_price_proposal (0057). Q6: nobody approves their
 * own proposal; User 5 may only as an Admin override, with a reason. */
export async function decidePriceProposal(input: DecidePriceProposalFormValues): Promise<ActionResult> {
  const parsed = decidePriceProposalSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { supabase } = await requireRole(["main_admin"]);
  const v = parsed.data;

  const { error } = await supabase.rpc("decide_price_proposal", {
    p_proposal_id: v.proposal_id,
    p_approved: v.approved,
    p_decision_reason: v.decision_reason ?? null,
    p_override_reason: v.override_reason ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true };
}

/** Re-checked by New Sale/New Order immediately before submit, so a
 * price changed server-side since the page loaded is never silently
 * different from what the Seller saw while filling the form. */
export async function getCurrentActivePrices(): Promise<ActivePrice[]> {
  const { supabase } = await requireRole(["seller", "main_admin"]);
  const { data } = await supabase.from("active_prices").select("*").is("superseded_at", null);
  return (data ?? []) as ActivePrice[];
}
