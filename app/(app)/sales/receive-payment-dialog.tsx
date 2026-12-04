"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { receivePayment } from "@/lib/sales/actions";

/** S-09/S-10. A repayment is recorded against this one sale and can
 * never exceed its own balance (not the customer's aggregate balance). */
export function ReceivePaymentDialog({
  saleId,
  balance,
  open,
  onOpenChange,
}: {
  saleId: string;
  balance: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"cash" | "bank_transfer">("cash");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setAmount("");
    setMethod("cash");
    setReference("");
    setNote("");
    setError(null);
  }

  function handleSubmit() {
    setError(null);
    startTransition(async () => {
      const result = await receivePayment({
        sale_id: saleId,
        amount: Number(amount),
        method,
        reference: reference || null,
        note: note || null,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("app.paymentReceivedTitle") });
      reset();
      onOpenChange(false);
      router.refresh();
    });
  }

  const canSubmit = Number(amount) > 0 && Number(amount) <= balance && (method !== "bank_transfer" || !!reference.trim());

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); onOpenChange(v); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("app.receivePaymentTitle")}</DialogTitle>
          <DialogDescription>
            {t("dashboardAndReports.balance")}: {balance.toLocaleString()}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rp-amount">{t("app.amountReceivedLabel")} <span aria-hidden>*</span></Label>
            <Input id="rp-amount" type="number" min="0" max={balance} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rp-method">{t("formLabels.paymentMethod")}</Label>
            <select
              id="rp-method"
              value={method}
              onChange={(e) => setMethod(e.target.value as "cash" | "bank_transfer")}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              <option value="cash">{t("app.paymentMethodCash")}</option>
              <option value="bank_transfer">{t("app.paymentMethodBankTransfer")}</option>
            </select>
          </div>
          {method === "bank_transfer" && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rp-reference">{t("formLabels.reference")} <span aria-hidden>*</span></Label>
              <Input id="rp-reference" value={reference} onChange={(e) => setReference(e.target.value)} />
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rp-note">{t("formLabels.notes")}</Label>
            <Input id="rp-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {error && <p className="text-sm text-status-error">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            {t("buttonsAndActions.cancel")}
          </Button>
          <Button onClick={handleSubmit} disabled={isPending || !canSubmit}>
            {t("buttonsAndActions.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
