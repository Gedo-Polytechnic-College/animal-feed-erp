import { describe, expect, it } from "vitest";
import { resolveActivePrice } from "./resolve-price";
import type { ActivePrice } from "@/lib/supabase/types";

function price(overrides: Partial<ActivePrice>): ActivePrice {
  return {
    id: crypto.randomUUID(),
    customer_id: null,
    product_id: "product-1",
    price_per_bag: 100,
    proposal_id: crypto.randomUUID(),
    effective_from: "2026-01-01T00:00:00Z",
    superseded_at: null,
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("resolveActivePrice", () => {
  it("picks the customer-specific price when one exists for that customer", () => {
    const standard = price({ price_per_bag: 100 });
    const customerSpecific = price({ customer_id: "customer-1", price_per_bag: 90 });
    const resolved = resolveActivePrice("product-1", "customer-1", [standard, customerSpecific]);
    expect(resolved?.price_per_bag).toBe(90);
  });

  it("falls back to the standard price when no customer-specific price exists", () => {
    const standard = price({ price_per_bag: 100 });
    const resolved = resolveActivePrice("product-1", "customer-1", [standard]);
    expect(resolved?.price_per_bag).toBe(100);
  });

  it("falls back to the standard price when no customer is chosen", () => {
    const standard = price({ price_per_bag: 100 });
    const customerSpecific = price({ customer_id: "customer-1", price_per_bag: 90 });
    const resolved = resolveActivePrice("product-1", null, [standard, customerSpecific]);
    expect(resolved?.price_per_bag).toBe(100);
  });

  it("returns null when no price is set yet for this product", () => {
    const resolved = resolveActivePrice("product-1", null, []);
    expect(resolved).toBeNull();
  });

  it("ignores a superseded price and falls through to the standard one", () => {
    const supersededCustomer = price({
      customer_id: "customer-1",
      price_per_bag: 80,
      superseded_at: "2026-01-02T00:00:00Z",
    });
    const standard = price({ price_per_bag: 100 });
    const resolved = resolveActivePrice("product-1", "customer-1", [supersededCustomer, standard]);
    expect(resolved?.price_per_bag).toBe(100);
  });

  it("ignores prices for a different product", () => {
    const otherProduct = price({ product_id: "product-2", price_per_bag: 50 });
    const resolved = resolveActivePrice("product-1", null, [otherProduct]);
    expect(resolved).toBeNull();
  });
});
