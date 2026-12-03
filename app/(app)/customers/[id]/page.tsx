import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/states/empty-state";
import type { Customer } from "@/lib/supabase/types";

/**
 * S-07: customer details, transactions and balance. There is no sales
 * ledger yet (sales/payments are Phase 4), so the balance shows zero
 * and the transaction tab is an empty state -- "Receive payment" is
 * left out entirely rather than built as a button with nothing behind
 * it, since receive_payment is also a Phase 4 event function.
 */
export default async function CustomerProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: customer } = await supabase.from("customers").select("*").eq("id", id).single();

  if (!customer) notFound();
  const c = customer as Customer;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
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
          <CardHeader>
            <CardTitle className="text-sm">{t("dashboardAndReports.balance")}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold">0.00 {t("unitsAndMoney.etb")}</p>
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
          <EmptyState title={t("app.noTransactionsYet")} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
