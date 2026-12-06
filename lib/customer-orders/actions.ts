"use server";

import { z } from "zod";
import { requireRole } from "@/lib/auth/require-role";

type ActionResult<T = { ok: true }> = { error: string } | T;

const createOrderSchema = z.object({
  customer_id: z.string().uuid("Choose a customer."),
  product_id: z.string().uuid("Choose a product."),
  bags: z.coerce.number().positive("Bags must be greater than zero."),
  needed_by_date: z.string().optional().nullable(),
  note: z.string().trim().max(2000).optional().nullable(),
});

/** Phase 4.2 item 3: create_customer_order (0067). Seller only. */
export async function createCustomerOrder(input: z.infer<typeof createOrderSchema>): Promise<ActionResult<{ ok: true; id: string }>> {
  const parsed = createOrderSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { supabase } = await requireRole(["seller", "main_admin"]);
  const v = parsed.data;

  const { data, error } = await supabase.rpc("create_customer_order", {
    p_customer_id: v.customer_id,
    p_product_id: v.product_id,
    p_bags: v.bags,
    p_needed_by_date: v.needed_by_date ?? null,
    p_note: v.note ?? null,
  });
  if (error) return { error: error.message };
  return { ok: true, id: data as string };
}

/** Seller or Main Admin; a reason is required. */
export async function cancelCustomerOrder(orderId: string, reason: string): Promise<ActionResult> {
  if (!reason.trim()) return { error: "A reason is required." };
  const { supabase } = await requireRole(["seller", "main_admin"]);
  const { error } = await supabase.rpc("cancel_customer_order", { p_order_id: orderId, p_reason: reason });
  if (error) return { error: error.message };
  return { ok: true };
}

/** Option C (your answer): the Seller confirms the "may fulfill" prompt
 * shown right after a sale is saved; this links the order to that sale. */
export async function fulfillCustomerOrder(orderId: string, saleId: string): Promise<ActionResult> {
  const { supabase } = await requireRole(["seller", "main_admin"]);
  const { error } = await supabase.rpc("fulfill_customer_order", { p_order_id: orderId, p_sale_id: saleId });
  if (error) return { error: error.message };
  return { ok: true };
}

/** Looks for one open order for this customer+product, for the
 * post-sale "This may fulfill order #X -- link it?" prompt. Read access
 * to customer_orders is already granted to seller/production/management/
 * main_admin by RLS -- this just narrows it to the one match that matters. */
export async function findMatchingOpenOrder(
  customerId: string,
  productIds: string[],
): Promise<{ id: string; bags: number; product_id: string } | null> {
  const { supabase } = await requireRole(["seller", "main_admin"]);
  if (productIds.length === 0) return null;

  const { data } = await supabase
    .from("customer_orders")
    .select("id, bags, product_id")
    .eq("customer_id", customerId)
    .eq("status", "open")
    .in("product_id", productIds)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  return data ?? null;
}
