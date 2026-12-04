import { createClient } from "@/lib/supabase/server";
import { NewSaleClient } from "./new-sale-client";
import type { Customer, Product, FgStockSummary } from "@/lib/supabase/types";

export default async function NewSalePage() {
  const supabase = await createClient();
  const [{ data: customers }, { data: products }, { data: stock }] = await Promise.all([
    supabase.from("customers").select("*").eq("active", true).order("name"),
    supabase.from("products").select("*").order("display_order"),
    supabase.from("fg_stock_summary").select("*"),
  ]);

  return (
    <NewSaleClient
      customers={(customers ?? []) as Customer[]}
      products={(products ?? []) as Product[]}
      stock={(stock ?? []) as FgStockSummary[]}
    />
  );
}
