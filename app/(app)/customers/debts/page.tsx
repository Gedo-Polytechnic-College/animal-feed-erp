import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import { ExportCsvButton } from "@/components/export/export-csv-button";
import { PrintButton } from "@/components/export/print-button";
import type { Customer, CustomerBalance } from "@/lib/supabase/types";

/** S-08: every customer with an outstanding balance, oldest debt
 * first. Q9: no credit limits or due dates -- balance and days
 * outstanding only, with debts over 30 days highlighted. */
export default async function CustomerDebtsPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: balances }, { data: customers }] = await Promise.all([
    supabase.from("customer_balances").select("*").gt("balance", 0).order("max_days_outstanding", { ascending: false }),
    supabase.from("customers").select("*"),
  ]);

  const balanceList = (balances ?? []) as CustomerBalance[];
  const customerById = new Map(((customers ?? []) as Customer[]).map((c) => [c.id, c]));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t("menuSeller.customerDebts")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <PrintButton />
          <ExportCsvButton
            rows={balanceList.map((b) => ({
              customer: customerById.get(b.customer_id)?.name ?? "",
              balance: b.balance,
              days_outstanding: b.max_days_outstanding ?? 0,
            }))}
            filename="customer-debts.csv"
            columns={[
              { key: "customer", header: t("menuSeller.customers") },
              { key: "balance", header: t("dashboardAndReports.balance") },
              { key: "days_outstanding", header: t("app.daysOutstandingLabel") },
            ]}
          />
        </div>
      </div>
      {balanceList.length === 0 ? (
        <EmptyState title={t("app.noOutstandingDebts")} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("menuSeller.customers")}</TableHead>
              <TableHead>{t("dashboardAndReports.balance")}</TableHead>
              <TableHead>{t("app.daysOutstandingLabel")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {balanceList.map((b) => (
              <TableRow key={b.customer_id} className={b.max_days_outstanding !== null && b.max_days_outstanding > 30 ? "bg-status-error/5" : undefined}>
                <TableCell className="font-medium">{customerById.get(b.customer_id)?.name ?? "—"}</TableCell>
                <TableCell>{Number(b.balance).toLocaleString()}</TableCell>
                <TableCell>
                  <Badge status={b.max_days_outstanding !== null && b.max_days_outstanding > 30 ? "error" : "neutral"}>
                    {b.max_days_outstanding ?? 0}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Link href={`/customers/${b.customer_id}`} className="text-primary underline-offset-4 hover:underline">
                    {t("buttonsAndActions.viewDetails")}
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
