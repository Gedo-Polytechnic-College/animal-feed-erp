import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { PriceManagementClient } from "./price-management-client";
import type { PriceProposal, ActivePrice, Product, Customer } from "@/lib/supabase/types";

/** M-08: Management proposes standard and special customer prices
 * (Q6); only User 5 decides (built on /main-management/prices).
 * Seller and Auditor also reach this page now (docs/proposals/
 * seller-price-list.md) -- read-only, the propose/decide UI and the
 * pending-proposals card hidden entirely for them. RLS already
 * enforces the same read access (0050, 0075); propose_price/
 * decide_price_proposal (0080) already reject them server-side
 * regardless of what this page shows (proven in 025_prices.sql). */
export default async function PricesPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };
  const canPropose = profile?.role === "management" || profile?.role === "main_admin";
  const canDecide = profile?.role === "main_admin";

  const [{ data: proposals }, { data: activePrices }, { data: products }, { data: customers }] = await Promise.all([
    canPropose || canDecide
      ? supabase.from("price_proposals").select("*").eq("status", "pending").order("created_at")
      : Promise.resolve({ data: [] }),
    supabase.from("active_prices").select("*").order("effective_from", { ascending: false }),
    supabase.from("products").select("*").order("display_order"),
    supabase.from("customers").select("*").eq("active", true).order("name"),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t("menuManagement.sellingPrices")}</h1>
        <Button asChild variant="outline">
          <Link href="/prices/history">{t("menuManagement.priceHistory")}</Link>
        </Button>
      </div>
      <PriceManagementClient
        proposals={(proposals ?? []) as PriceProposal[]}
        activePrices={(activePrices ?? []) as ActivePrice[]}
        products={(products ?? []) as Product[]}
        customers={(customers ?? []) as Customer[]}
        currentUserId={auth.user?.id ?? ""}
        canPropose={canPropose}
        canDecide={canDecide}
      />
    </div>
  );
}
