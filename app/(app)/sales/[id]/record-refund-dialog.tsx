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
import { recordRefund } from "@/lib/sales/actions";

/** MM-29, Q12: only User 5 records a refund, and it can never exceed
 * the amount actually received for this sale. */
export function RecordRefundDialog({
  voidRequestId,
  maxAmount,
  open,
  onOpenChange,
}: {
  voidRequestId: string;
  maxAmount: number;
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
      const result = await recordRefund({
        void_request_id: voidRequestId,
        amount: Number(amount),
        method,
        reference: reference || null,
        note: note || null,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("app.refundRecorded") });
      reset();
      onOpenChange(false);
      router.refresh();
    });
  }

  const canSubmit = Number(amount) > 0 && Number(amount) <= maxAmount && (method !== "bank_transfer" || !!reference.trim());

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); onOpenChange(v); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("app.recordRefundTitle")}</DialogTitle>
          <DialogDescription>{t("app.recordRefundBody", { n: maxAmount })}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="refund-amount">{t("app.amountReceivedLabel")} <span aria-hidden>*</span></Label>
            <Input id="refund-amount" type="number" min="0" max={maxAmount} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="refund-method">{t("formLabels.paymentMethod")}</Label>
            <select
              id="refund-method"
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
              <Label htmlFor="refund-reference">{t("formLabels.reference")} <span aria-hidden>*</span></Label>
              <Input id="refund-reference" value={reference} onChange={(e) => setReference(e.target.value)} />
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="refund-note">{t("formLabels.notes")}</Label>
            <Input id="refund-note" value={note} onChange={(e) => setNote(e.target.value)} />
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
