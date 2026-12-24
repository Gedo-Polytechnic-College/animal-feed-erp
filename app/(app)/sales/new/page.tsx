import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { NewSaleClient } from "./new-sale-client";
import type { Customer, Product, FgStockSummary, ActivePrice } from "@/lib/supabase/types";

export default async function NewSalePage() {
  const supabase = await createClient();

  // Phase 6 item 7: /sales is in the Auditor's own menu for the read-only
  // history, but canAccessPath grants the whole /sales/* subtree -- this
  // page is the one write screen under it, so it gates itself.
  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };
  if (profile?.role === "auditor") redirect("/access-denied");

  const [{ data: customers }, { data: products }, { data: stock }, { data: activePrices }, { data: settingRows }] = await Promise.all([
    supabase.from("customers").select("*").eq("active", true).order("name"),
    supabase.from("products").select("*").order("display_order"),
    supabase.from("fg_stock_summary").select("*"),
    supabase.from("active_prices").select("*").is("superseded_at", null),
    supabase.from("settings").select("*").eq("key", "dates.max_backdate_days"),
  ]);
  const maxBackdateDays = Number(settingRows?.[0]?.value ?? 30);

  return (
    <NewSaleClient
      customers={(customers ?? []) as Customer[]}
      products={(products ?? []) as Product[]}
      stock={(stock ?? []) as FgStockSummary[]}
      activePrices={(activePrices ?? []) as ActivePrice[]}
      maxBackdateDays={maxBackdateDays}
    />
  );
}
