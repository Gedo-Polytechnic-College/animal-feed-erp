import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/i18n/format-date";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import type { Sale, SaleBalance, Customer } from "@/lib/supabase/types";

const STATUS_BADGE = { completed: "approved", void_requested: "pending", voided: "error" } as const;

/** S-03: sales history, newest first. */
export default async function SalesHistoryPage() {
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();

  const [{ data: sales }, { data: balances }, { data: customers }] = await Promise.all([
    supabase.from("sales").select("*").order("created_at", { ascending: false }).limit(100),
    supabase.from("sale_balances").select("*"),
    supabase.from("customers").select("*"),
  ]);

  const saleList = (sales ?? []) as Sale[];
  const balanceBySale = new Map(((balances ?? []) as SaleBalance[]).map((b) => [b.sale_id, b]));
  const customerById = new Map(((customers ?? []) as Customer[]).map((c) => [c.id, c]));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t("menuSeller.salesHistory")}</h1>
        <Button asChild>
          <Link href="/sales/new">{t("menuSeller.newSale")}</Link>
        </Button>
      </div>

      {saleList.length === 0 ? (
        <EmptyState title={t("app.noSalesYet")} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.date")}</TableHead>
              <TableHead>{t("menuSeller.customers")}</TableHead>
              <TableHead>{t("formLabels.total")}</TableHead>
              <TableHead>{t("dashboardAndReports.balance")}</TableHead>
              <TableHead>{t("statusLabels.status")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {saleList.map((s) => (
              <TableRow key={s.id}>
                <TableCell>{formatDate(s.sale_date, locale)}</TableCell>
                <TableCell>{customerById.get(s.customer_id)?.name ?? "—"}</TableCell>
                <TableCell>{Number(s.total_amount).toLocaleString()}</TableCell>
                <TableCell>{Number(balanceBySale.get(s.id)?.balance ?? 0).toLocaleString()}</TableCell>
                <TableCell>
                  <Badge status={STATUS_BADGE[s.status]}>{t(`app.saleStatus.${s.status}`)}</Badge>
                </TableCell>
                <TableCell>
                  <Link href={`/sales/${s.id}`} className="text-primary underline-offset-4 hover:underline">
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
