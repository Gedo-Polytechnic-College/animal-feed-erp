"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { recordExpense } from "@/lib/finance/actions";
import type { Expense, ExpenseCategory, PaymentOrExpenseMethod } from "@/lib/supabase/types";

const EXPENSE_CATEGORIES: ExpenseCategory[] = ["electricity_water", "rent", "machine_maintenance", "fuel_transport"];
const CATEGORY_KEY: Record<ExpenseCategory, string> = {
  electricity_water: "app.expenseCategoryElectricityWater",
  rent: "app.expenseCategoryRent",
  machine_maintenance: "app.expenseCategoryMachineMaintenance",
  fuel_transport: "app.expenseCategoryFuelTransport",
};

// Finding 2 (docs/audits/business-questions.md Q9): expenses has no
// "commission" category and no link to commission_payments/
// commission_accrual at all, so a commission or salary payout
// mis-recorded here would double-expense it (once through this entry's
// overhead allocation, once through the commission it already accrues
// automatically). This can't be a CHECK constraint (the category list is
// already closed and has nothing commission-shaped to forbid) -- a soft,
// client-side keyword warning is the cheapest catch before the save.
const COMMISSION_OR_SALARY_KEYWORDS = ["commission", "salary", "bonus", "komishinii", "mindaa"];

function looksLikeCommissionOrSalary(description: string): boolean {
  const lower = description.toLowerCase();
  return COMMISSION_OR_SALARY_KEYWORDS.some((kw) => lower.includes(kw));
}

export function ExpensesClient({ expenses }: { expenses: Expense[] }) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [category, setCategory] = useState<ExpenseCategory>(EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState<PaymentOrExpenseMethod>("cash");
  const [reference, setReference] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  function submitExpense() {
    startTransition(async () => {
      const result = await recordExpense(category, Number(amount), date, method, reference || null, description || null);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setAmount("");
      setReference("");
      setDescription("");
      toast({ title: t("app.expenseRecorded") });
      router.refresh();
    });
  }

  function handleRecord() {
    setError(null);
    if (looksLikeCommissionOrSalary(description)) {
      setConfirmOpen(true);
      return;
    }
    submitExpense();
  }

  function handleConfirmAnyway() {
    setConfirmOpen(false);
    submitExpense();
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("app.expenseFormTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="expense-category">{t("app.expenseCategoryLabel")} <span aria-hidden>*</span></Label>
            <select
              id="expense-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{t(CATEGORY_KEY[c])}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="expense-amount">{t("app.amountLabel")} <span aria-hidden>*</span></Label>
            <Input id="expense-amount" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="expense-date">{t("formLabels.date")} <span aria-hidden>*</span></Label>
            <Input id="expense-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="expense-method">{t("formLabels.paymentMethod")} <span aria-hidden>*</span></Label>
            <select
              id="expense-method"
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentOrExpenseMethod)}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              <option value="cash">{t("formLabels.cash")}</option>
              <option value="bank_transfer">{t("app.paymentMethodBankTransfer")}</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="expense-reference">{t("formLabels.reference")}{method === "bank_transfer" && <span aria-hidden> *</span>}</Label>
            <Input id="expense-reference" value={reference} onChange={(e) => setReference(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="expense-description">{t("formLabels.notes")}</Label>
            <Input id="expense-description" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          {error && <p className="text-sm text-destructive sm:col-span-2">{error}</p>}
          <div className="sm:col-span-2">
            <Button onClick={handleRecord} disabled={isPending || !amount}>{t("app.recordButton")}</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("app.expenseHistoryTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {expenses.length === 0 ? (
            <p className="text-sm text-foreground/60">{t("app.noTransactionsYet")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("formLabels.date")}</TableHead>
                  <TableHead>{t("app.expenseCategoryLabel")}</TableHead>
                  <TableHead>{t("app.amountLabel")}</TableHead>
                  <TableHead>{t("formLabels.paymentMethod")}</TableHead>
                  <TableHead>{t("formLabels.notes")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {expenses.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell>{e.expense_date}</TableCell>
                    <TableCell>{t(CATEGORY_KEY[e.category])}</TableCell>
                    <TableCell>{e.amount}</TableCell>
                    <TableCell>{t(e.method === "cash" ? "formLabels.cash" : "app.paymentMethodBankTransfer")}</TableCell>
                    <TableCell>{e.description ?? ""}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("app.expenseLooksLikeCommissionTitle")}</DialogTitle>
            <DialogDescription>{t("app.expenseLooksLikeCommissionBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              {t("buttonsAndActions.cancel")}
            </Button>
            <Button onClick={handleConfirmAnyway} disabled={isPending}>
              {t("app.recordAnywayButton")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
