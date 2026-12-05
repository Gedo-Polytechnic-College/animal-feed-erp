import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { SalesHistoryClient } from "./sales-history-client";
import type { Sale, SaleBalance, Customer } from "@/lib/supabase/types";

/** S-03: sales history, newest first. */
export default async function SalesHistoryPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: sales }, { data: balances }, { data: customers }] = await Promise.all([
    supabase.from("sales").select("*").order("created_at", { ascending: false }).limit(100),
    supabase.from("sale_balances").select("*"),
    supabase.from("customers").select("*"),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t("menuSeller.salesHistory")}</h1>
        <Button asChild>
          <Link href="/sales/new">{t("menuSeller.newSale")}</Link>
        </Button>
      </div>
      <SalesHistoryClient
        sales={(sales as Sale[] | null) ?? []}
        balances={(balances as SaleBalance[] | null) ?? []}
        customers={(customers as Customer[] | null) ?? []}
      />
    </div>
  );
}
