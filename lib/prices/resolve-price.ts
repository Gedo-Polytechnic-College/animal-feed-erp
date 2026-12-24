import type { ActivePrice } from "@/lib/supabase/types";

/**
 * Mirrors save_sale/create_customer_order's own fallback order exactly
 * (migration 0157): a customer-specific price for this product first,
 * else the standard (customer_id null) price, else none.
 */
export function resolveActivePrice(
  productId: string,
  customerId: string | null,
  activePrices: ActivePrice[],
): ActivePrice | null {
  if (customerId) {
    const customerPrice = activePrices.find(
      (ap) => ap.superseded_at === null && ap.product_id === productId && ap.customer_id === customerId,
    );
    if (customerPrice) return customerPrice;
  }
  const standardPrice = activePrices.find(
    (ap) => ap.superseded_at === null && ap.product_id === productId && ap.customer_id === null,
  );
  return standardPrice ?? null;
}
