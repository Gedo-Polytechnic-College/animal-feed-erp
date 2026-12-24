"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { EthiopianDateDisplay } from "@/components/shared/ethiopian-date-display";
import { formatDocNumber } from "@/lib/shared/doc-number";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import type { Sale, SaleBalance, Customer } from "@/lib/supabase/types";

const STATUS_BADGE = { completed: "approved", void_requested: "pending", voided: "error" } as const;

export function SalesHistoryClient({
  sales,
  balances,
  customers,
}: {
  sales: Sale[];
  balances: SaleBalance[];
  customers: Customer[];
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [search, setSearch] = useState("");

  const balanceBySale = new Map(balances.map((b) => [b.sale_id, b]));
  const customerById = new Map(customers.map((c) => [c.id, c]));

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sales;
    return sales.filter((s) => {
      const customerName = customers.find((c) => c.id === s.customer_id)?.name ?? "";
      return (
        customerName.toLowerCase().includes(q) ||
        formatDocNumber("S", s.sale_no).toLowerCase().includes(q) ||
        s.gov_receipt_no.toLowerCase().includes(q)
      );
    });
  }, [sales, search, customers]);

  if (sales.length === 0) {
    return <EmptyState title={t("app.noSalesYet")} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <Input
        placeholder={t("navigationGeneral.search")}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="max-w-xs"
      />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("formLabels.saleNo")}</TableHead>
            <TableHead>{t("formLabels.govReceiptNo")}</TableHead>
            <TableHead>{t("formLabels.date")}</TableHead>
            <TableHead>{t("menuSeller.customers")}</TableHead>
            <TableHead>{t("formLabels.total")}</TableHead>
            <TableHead>{t("dashboardAndReports.balance")}</TableHead>
            <TableHead>{t("statusLabels.status")}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtered.map((s) => (
            <TableRow key={s.id}>
              <TableCell className="font-mono">{formatDocNumber("S", s.sale_no)}</TableCell>
              <TableCell className="font-mono">{s.gov_receipt_no}</TableCell>
              <TableCell><EthiopianDateDisplay value={s.sale_date} language={locale} /></TableCell>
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
    </div>
  );
}
