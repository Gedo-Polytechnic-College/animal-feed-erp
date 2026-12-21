import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SalesLedgerClient } from "./sales-ledger-client";
import { ReceivePaymentQuickButton } from "./receive-payment-quick-button";
import type { Customer, Sale, SaleBalance, CustomerBalance } from "@/lib/supabase/types";

/** S-05/S-06/S-07: customer details, balance and sales ledger (Q9: no
 * credit limits or due dates -- balance and days outstanding only). */
export default async function CustomerProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const t = await getTranslations();
  const supabase = await createClient();
  const [{ data: customer }, { data: sales }, { data: balances }, { data: customerBalance }] = await Promise.all([
    supabase.from("customers").select("*").eq("id", id).single(),
    supabase.from("sales").select("*").eq("customer_id", id).order("sale_date", { ascending: false }),
    supabase.from("sale_balances").select("*").eq("customer_id", id),
    supabase.from("customer_balances").select("*").eq("customer_id", id).maybeSingle(),
  ]);

  if (!customer) notFound();
  const c = customer as Customer;
  const saleList = (sales ?? []) as Sale[];
  const balanceList = (balances ?? []) as SaleBalance[];
  const balanceBySale = new Map(balanceList.map((b) => [b.sale_id, b]));
  const cb = customerBalance as CustomerBalance | null;

  const oldestUnpaid = balanceList
    .filter((b) => b.balance > 0)
    .sort((a, b) => new Date(a.sale_date).getTime() - new Date(b.sale_date).getTime())[0];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">{c.name}</h1>
          <p className="text-sm text-foreground/60">{c.phone ?? "—"}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge status={c.active ? "approved" : "neutral"}>
            {c.active ? t("statusLabels.active") : t("statusLabels.inactive")}
          </Badge>
          <Button asChild variant="outline">
            <Link href={`/customers/${c.id}/edit`}>{t("buttonsAndActions.edit")}</Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-sm">{t("dashboardAndReports.balance")}</CardTitle>
            {oldestUnpaid && <ReceivePaymentQuickButton saleId={oldestUnpaid.sale_id} balance={Number(oldestUnpaid.balance)} />}
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">{Number(cb?.balance ?? 0).toLocaleString()} {t("unitsAndMoney.etb")}</p>
            {cb && cb.max_days_outstanding !== null && (
              <p className={`text-sm ${cb.max_days_outstanding > 30 ? "text-status-error" : "text-foreground/60"}`}>
                {t("app.daysOutstandingLabel")}: {cb.max_days_outstanding}
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t("formLabels.townLocation")}</CardTitle>
          </CardHeader>
          <CardContent>
            <p>{c.town ?? "—"}{c.kebele ? `, ${c.kebele}` : ""}</p>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="transactions">
        <TabsList>
          <TabsTrigger value="transactions">{t("dashboardAndReports.transactions")}</TabsTrigger>
        </TabsList>
        <TabsContent value="transactions">
          <SalesLedgerClient sales={saleList} balances={balanceBySale} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
