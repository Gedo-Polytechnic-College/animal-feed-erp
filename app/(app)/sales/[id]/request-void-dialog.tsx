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
import { requestVoid } from "@/lib/sales/actions";

/** S-03/S-04, Q12: the Seller requests a void with a reason and
 * whether the bags were already handed over to the customer. */
export function RequestVoidDialog({
  saleId,
  open,
  onOpenChange,
}: {
  saleId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [reason, setReason] = useState("");
  const [bagsHandedOver, setBagsHandedOver] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setReason("");
    setBagsHandedOver(false);
    setError(null);
  }

  function handleSubmit() {
    setError(null);
    startTransition(async () => {
      const result = await requestVoid({ sale_id: saleId, reason, bags_handed_over: bagsHandedOver });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("app.voidRequestSubmitted") });
      reset();
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); onOpenChange(v); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("app.requestVoidTitle")}</DialogTitle>
          <DialogDescription>{t("app.requestVoidBody")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="void-reason">{t("formLabels.reason")} <span aria-hidden>*</span></Label>
            <Input id="void-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={bagsHandedOver} onChange={(e) => setBagsHandedOver(e.target.checked)} />
            {t("app.bagsHandedOverLabel")}
          </label>
          {error && <p className="text-sm text-status-error">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            {t("buttonsAndActions.cancel")}
          </Button>
          <Button onClick={handleSubmit} disabled={isPending || !reason.trim()}>
            {t("buttonsAndActions.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
