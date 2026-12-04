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
import { recordPhysicalReturn } from "@/lib/sales/actions";

/** S-04, Q12: the Seller records the physical return, split
 * fit-for-resale vs damaged -- damaged bags are held, not resold. */
export function RecordReturnDialog({
  voidRequestId,
  maxBags,
  open,
  onOpenChange,
}: {
  voidRequestId: string;
  maxBags: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [bags, setBags] = useState("");
  const [condition, setCondition] = useState<"fit_for_resale" | "damaged">("fit_for_resale");
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setBags("");
    setCondition("fit_for_resale");
    setError(null);
  }

  function handleSubmit() {
    setError(null);
    startTransition(async () => {
      const result = await recordPhysicalReturn({ void_request_id: voidRequestId, bags_returned: Number(bags), condition });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("app.physicalReturnRecorded") });
      reset();
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); onOpenChange(v); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("app.recordPhysicalReturnTitle")}</DialogTitle>
          <DialogDescription>{t("app.recordPhysicalReturnBody", { n: maxBags })}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="return-bags">{t("formLabels.bags")} <span aria-hidden>*</span></Label>
            <Input id="return-bags" type="number" min="0" max={maxBags} step="1" value={bags} onChange={(e) => setBags(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="return-condition">{t("app.returnConditionLabel")}</Label>
            <select
              id="return-condition"
              value={condition}
              onChange={(e) => setCondition(e.target.value as "fit_for_resale" | "damaged")}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              <option value="fit_for_resale">{t("app.conditionFitForResale")}</option>
              <option value="damaged">{t("app.conditionDamaged")}</option>
            </select>
          </div>
          {error && <p className="text-sm text-status-error">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            {t("buttonsAndActions.cancel")}
          </Button>
          <Button onClick={handleSubmit} disabled={isPending || !bags || Number(bags) <= 0}>
            {t("buttonsAndActions.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
