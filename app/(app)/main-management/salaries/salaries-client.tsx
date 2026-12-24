"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { recordCommissionPayment } from "@/lib/finance/actions";
import type { CommissionBeneficiaryType, CommissionOwed, CommissionPayment, PaymentOrExpenseMethod, Profile, Worker } from "@/lib/supabase/types";

type OwedRow = CommissionOwed & { name: string };

export function SalariesClient({
  owed,
  workers,
  profiles,
  payments,
  workerNames,
  profileNames,
  canWrite,
}: {
  owed: OwedRow[];
  workers: Worker[];
  profiles: Profile[];
  payments: CommissionPayment[];
  workerNames: Record<string, string>;
  profileNames: Record<string, string>;
  canWrite: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [beneficiaryType, setBeneficiaryType] = useState<CommissionBeneficiaryType>("worker");
  const beneficiaryOptions = beneficiaryType === "worker" ? workers : profiles;
  const [beneficiaryId, setBeneficiaryId] = useState(beneficiaryOptions[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const today = new Date().toISOString().slice(0, 10);
  const [periodStart, setPeriodStart] = useState(today);
  const [periodEnd, setPeriodEnd] = useState(today);
  const [method, setMethod] = useState<PaymentOrExpenseMethod>("cash");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const currentOwed = useMemo(
    () => owed.find((o) => o.beneficiary_type === beneficiaryType && o.beneficiary_id === beneficiaryId)?.owed ?? 0,
    [owed, beneficiaryType, beneficiaryId],
  );

  function nameFor(p: CommissionPayment): string {
    const id = p.worker_id ?? p.profile_id ?? "";
    return p.beneficiary_type === "worker" ? (workerNames[id] ?? id) : (profileNames[id] ?? id);
  }

  function handleRecord() {
    setError(null);
    startTransition(async () => {
      const result = await recordCommissionPayment(
        beneficiaryType, beneficiaryId, Number(amount), periodStart, periodEnd, method, reference || null, note || null,
      );
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setAmount("");
      setReference("");
      setNote("");
      toast({ title: t("app.commissionPaymentRecorded") });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("app.commissionLedgerTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {owed.length === 0 ? (
            <p className="text-sm text-foreground/60">{t("app.noTransactionsYet")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("app.commissionBeneficiaryLabel")}</TableHead>
                  <TableHead>{t("app.commissionAccruedLabel")}</TableHead>
                  <TableHead>{t("app.commissionPaidLabel")}</TableHead>
                  <TableHead>{t("app.commissionOwedLabel")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {owed.map((o) => (
                  <TableRow key={`${o.beneficiary_type}-${o.beneficiary_id}`}>
                    <TableCell>{o.name}</TableCell>
                    <TableCell>{o.accrued}</TableCell>
                    <TableCell>{o.paid}</TableCell>
                    <TableCell>{o.owed}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {canWrite && (
      <Card>
        <CardHeader>
          <CardTitle>{t("app.commissionPaymentFormTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="commission-beneficiary-type">{t("app.commissionBeneficiaryTypeLabel")} <span aria-hidden>*</span></Label>
            <select
              id="commission-beneficiary-type"
              value={beneficiaryType}
              onChange={(e) => {
                const next = e.target.value as CommissionBeneficiaryType;
                setBeneficiaryType(next);
                setBeneficiaryId((next === "worker" ? workers : profiles)[0]?.id ?? "");
              }}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              <option value="worker">{t("app.commissionBeneficiaryTypeWorker")}</option>
              <option value="profile">{t("app.commissionBeneficiaryTypeProfile")}</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="commission-beneficiary">{t("app.commissionBeneficiaryLabel")} <span aria-hidden>*</span></Label>
            <select
              id="commission-beneficiary"
              value={beneficiaryId}
              onChange={(e) => setBeneficiaryId(e.target.value)}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              {beneficiaryOptions.map((b) => (
                <option key={b.id} value={b.id}>{b.full_name}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="commission-amount">{t("app.amountLabel")} <span aria-hidden>*</span></Label>
            <Input id="commission-amount" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <p className="text-xs text-foreground/60">{t("app.commissionOwedLabel")}: {currentOwed}</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="commission-method">{t("formLabels.paymentMethod")} <span aria-hidden>*</span></Label>
            <select
              id="commission-method"
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentOrExpenseMethod)}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              <option value="cash">{t("formLabels.cash")}</option>
              <option value="bank_transfer">{t("app.paymentMethodBankTransfer")}</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="commission-period-start">{t("app.commissionPeriodStartLabel")} <span aria-hidden>*</span></Label>
            <Input id="commission-period-start" type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="commission-period-end">{t("app.commissionPeriodEndLabel")} <span aria-hidden>*</span></Label>
            <Input id="commission-period-end" type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="commission-reference">{t("formLabels.reference")}{method === "bank_transfer" && <span aria-hidden> *</span>}</Label>
            <Input id="commission-reference" value={reference} onChange={(e) => setReference(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="commission-note">{t("formLabels.notes")}</Label>
            <Input id="commission-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {error && <p className="text-sm text-destructive sm:col-span-2">{error}</p>}
          <div className="sm:col-span-2">
            <Button onClick={handleRecord} disabled={isPending || !amount || !beneficiaryId}>{t("app.recordButton")}</Button>
          </div>
        </CardContent>
      </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t("app.commissionPaymentHistoryTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {payments.length === 0 ? (
            <p className="text-sm text-foreground/60">{t("app.noTransactionsYet")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("app.commissionBeneficiaryLabel")}</TableHead>
                  <TableHead>{t("app.amountLabel")}</TableHead>
                  <TableHead>{t("app.commissionPeriodStartLabel")}</TableHead>
                  <TableHead>{t("app.commissionPeriodEndLabel")}</TableHead>
                  <TableHead>{t("formLabels.paymentMethod")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>{nameFor(p)}</TableCell>
                    <TableCell>{p.amount}</TableCell>
                    <TableCell>{p.period_start}</TableCell>
                    <TableCell>{p.period_end}</TableCell>
                    <TableCell>{t(p.method === "cash" ? "formLabels.cash" : "app.paymentMethodBankTransfer")}</TableCell>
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
