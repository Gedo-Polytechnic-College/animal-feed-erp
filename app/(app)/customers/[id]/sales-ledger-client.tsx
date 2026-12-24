"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { EthiopianDateDisplay } from "@/components/shared/ethiopian-date-display";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import { ReceivePaymentDialog } from "../../sales/receive-payment-dialog";
import type { Sale, SaleBalance } from "@/lib/supabase/types";

const STATUS_BADGE = { completed: "approved", void_requested: "pending", voided: "error" } as const;

/** S-05/S-06/S-07, S-09: this customer's sales and their balances --
 * "Receive payment" is recorded against the one sale chosen here. */
export function SalesLedgerClient({ sales, balances }: { sales: Sale[]; balances: Map<string, SaleBalance> }) {
  const t = useTranslations();
  const locale = useLocale();
  const [payingSale, setPayingSale] = useState<{ id: string; balance: number } | null>(null);

  if (sales.length === 0) {
    return <EmptyState title={t("app.noTransactionsYet")} />;
  }

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("formLabels.date")}</TableHead>
            <TableHead>{t("formLabels.total")}</TableHead>
            <TableHead>{t("dashboardAndReports.balance")}</TableHead>
            <TableHead>{t("app.daysOutstandingLabel")}</TableHead>
            <TableHead>{t("statusLabels.status")}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {sales.map((s) => {
            const b = balances.get(s.id);
            const balance = Number(b?.balance ?? 0);
            const daysOutstanding = b?.days_outstanding ?? 0;
            return (
              <TableRow key={s.id}>
                <TableCell><EthiopianDateDisplay value={s.sale_date} language={locale} /></TableCell>
                <TableCell>{Number(s.total_amount).toLocaleString()}</TableCell>
                <TableCell>{balance.toLocaleString()}</TableCell>
                <TableCell>
                  {balance > 0 ? (
                    <Badge status={daysOutstanding > 30 ? "error" : "neutral"}>{daysOutstanding}</Badge>
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell>
                  <Badge status={STATUS_BADGE[s.status]}>{t(`app.saleStatus.${s.status}`)}</Badge>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Link href={`/sales/${s.id}`} className="text-primary underline-offset-4 hover:underline">
                      {t("buttonsAndActions.viewDetails")}
                    </Link>
                    {s.status === "completed" && balance > 0 && (
                      <Button size="sm" onClick={() => setPayingSale({ id: s.id, balance })}>
                        {t("app.receivePaymentTitle")}
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <ReceivePaymentDialog
        saleId={payingSale?.id ?? ""}
        balance={payingSale?.balance ?? 0}
        open={payingSale !== null}
        onOpenChange={(open) => !open && setPayingSale(null)}
      />
    </>
  );
}
