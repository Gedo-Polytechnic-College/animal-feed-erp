import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { OrdersListClient } from "./orders-list-client";
import type { CustomerOrder, CustomerName, Product } from "@/lib/supabase/types";

/** Phase 4.2 item 3: customer orders. Seller creates them; Production,
 * Management and Main Admin see the open ones (and here, all of them). */
export default async function OrdersPage() {
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();

  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };
  const canCreate = profile?.role === "seller" || profile?.role === "main_admin";

  const [{ data: orders }, { data: customers }, { data: products }] = await Promise.all([
    supabase.from("customer_orders").select("*").order("created_at", { ascending: false }),
    // Production has customer_orders_select but no customers_select --
    // this narrow view is id/name only, see 0138.
    supabase.from("customer_names").select("*"),
    supabase.from("products").select("*"),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t("menuSeller.customerOrders")}</h1>
        {canCreate && (
          <Button asChild>
            <Link href="/orders/new">{t("menuSeller.newOrder")}</Link>
          </Button>
        )}
      </div>
      <OrdersListClient
        orders={(orders ?? []) as CustomerOrder[]}
        customers={(customers ?? []) as CustomerName[]}
        products={(products ?? []) as Product[]}
        canCancel={canCreate}
        locale={locale}
      />
    </div>
  );
}
