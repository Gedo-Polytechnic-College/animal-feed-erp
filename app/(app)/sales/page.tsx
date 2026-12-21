import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { ExportCsvButton } from "@/components/export/export-csv-button";
import { PrintButton } from "@/components/export/print-button";
import { SalesHistoryClient } from "./sales-history-client";
import type { Sale, SaleBalance, Customer } from "@/lib/supabase/types";

/** S-03: sales history, newest first. */
export default async function SalesHistoryPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };
  const canCreateSale = profile?.role !== "auditor";

  const [{ data: sales }, { data: balances }, { data: customers }] = await Promise.all([
    supabase.from("sales").select("*").order("created_at", { ascending: false }).limit(100),
    supabase.from("sale_balances").select("*"),
    supabase.from("customers").select("*"),
  ]);

  const saleList = (sales as Sale[] | null) ?? [];
  const customerList = (customers as Customer[] | null) ?? [];
  const customerById = new Map(customerList.map((c) => [c.id, c.name]));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t("menuSeller.salesHistory")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <PrintButton />
          <ExportCsvButton
            rows={saleList.map((s) => ({
              date: s.sale_date,
              customer: customerById.get(s.customer_id) ?? s.customer_id,
              total: s.total_amount,
              status: s.status,
            }))}
            filename="sales.csv"
            columns={[
              { key: "date", header: t("formLabels.date") },
              { key: "customer", header: t("formLabels.customer") },
              { key: "total", header: t("formLabels.total") },
              { key: "status", header: t("statusLabels.status") },
            ]}
          />
          {canCreateSale && (
            <Button asChild data-no-print>
              <Link href="/sales/new">{t("menuSeller.newSale")}</Link>
            </Button>
          )}
        </div>
      </div>
      <SalesHistoryClient
        sales={saleList}
        balances={(balances as SaleBalance[] | null) ?? []}
        customers={customerList}
      />
    </div>
  );
}
