"use client";

import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { ExportCsvButton } from "@/components/export/export-csv-button";
import type { CashBankMovement } from "@/lib/supabase/types";

const CATEGORY_KEY: Record<string, string> = {
  sale_payment: "app.cashBankCategorySalePayment",
  supplier_payment: "app.cashBankCategorySupplierPayment",
  transport_fee: "app.cashBankCategoryTransportFee",
  refund: "app.cashBankCategoryRefund",
  commission_payment: "app.cashBankCategoryCommissionPayment",
  expense: "app.cashBankCategoryExpense",
  capital_withdrawal: "app.cashBankCategoryCapitalWithdrawal",
  capital_inflow: "app.cashBankCategoryCapitalInflow",
};

export function CashBankClient({ movements, balance }: { movements: CashBankMovement[]; balance: number }) {
  const t = useTranslations();

  // Oldest-first, with each row's own running balance -- then shown
  // newest-first to match every other history table on this screen.
  const withRunningBalance = [...movements]
    .reverse()
    .reduce<(CashBankMovement & { running: number })[]>((acc, m) => {
      const previousBalance = acc.length > 0 ? acc[acc.length - 1].running : 0;
      return [...acc, { ...m, running: previousBalance + m.amount }];
    }, [])
    .reverse();

  const csvRows = withRunningBalance.map((m) => ({
    date: m.movement_date,
    category: t(CATEGORY_KEY[m.category] ?? m.category),
    amount: m.amount,
    balance: m.running,
    reference: m.reference ?? "",
  }));

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("app.cashBankRunningBalanceLabel")}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-2xl font-semibold">{balance.toLocaleString()}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>{t("menuMainManagement.cashAndBankOverview")}</CardTitle>
          <ExportCsvButton
            rows={csvRows}
            columns={[
              { key: "date", header: t("formLabels.date") },
              { key: "category", header: t("app.expenseCategoryLabel") },
              { key: "amount", header: t("app.amountLabel") },
              { key: "balance", header: t("app.cashBankRunningBalanceLabel") },
              { key: "reference", header: t("formLabels.reference") },
            ]}
            filename="cash-bank-movements.csv"
          />
        </CardHeader>
        <CardContent>
          {movements.length === 0 ? (
            <p className="text-sm text-foreground/60">{t("app.noTransactionsYet")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("formLabels.date")}</TableHead>
                  <TableHead>{t("app.expenseCategoryLabel")}</TableHead>
                  <TableHead>{t("app.amountLabel")}</TableHead>
                  <TableHead>{t("app.cashBankRunningBalanceLabel")}</TableHead>
                  <TableHead>{t("formLabels.reference")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {withRunningBalance.map((m, i) => (
                  <TableRow key={`${m.reference_type}-${m.reference_id}-${i}`}>
                    <TableCell>{m.movement_date}</TableCell>
                    <TableCell>{t(CATEGORY_KEY[m.category] ?? m.category)}</TableCell>
                    <TableCell>{m.amount}</TableCell>
                    <TableCell>{m.running}</TableCell>
                    <TableCell>{m.reference ?? ""}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
