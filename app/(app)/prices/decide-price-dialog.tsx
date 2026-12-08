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
import { OverrideReasonField } from "@/components/shared/override-reason-field";
import { useToast } from "@/hooks/use-toast";
import { decidePriceProposal } from "@/lib/prices/actions";
import type { PriceProposal } from "@/lib/supabase/types";

/** M-08/MM-06. Q6: nobody approves their own proposal; User 5 may only
 * as an Admin override, with a reason. */
export function DecidePriceDialog({
  proposal,
  approved,
  isOwnProposal,
  open,
  onOpenChange,
}: {
  proposal: PriceProposal | null;
  approved: boolean;
  isOwnProposal: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  function handleConfirm() {
    if (!proposal) return;
    setError(null);
    startTransition(async () => {
      const result = await decidePriceProposal({
        proposal_id: proposal.id,
        approved,
        decision_reason: reason || null,
        override_reason: isOwnProposal ? reason : null,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("app.priceDecisionRecorded") });
      setReason("");
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) setReason(""); onOpenChange(v); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{approved ? t("buttonsAndActions.approve") : t("buttonsAndActions.reject")}</DialogTitle>
          <DialogDescription>
            {isOwnProposal ? t("app.adminOverrideReasonBody") : t("app.priceDecisionDialogBody")}
          </DialogDescription>
        </DialogHeader>
        {isOwnProposal ? (
          <OverrideReasonField value={reason} onChange={setReason} id="price-decision-reason" />
        ) : (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="price-decision-reason">
              {t("formLabels.reason")} {!approved && <span aria-hidden>*</span>}
            </Label>
            <Input id="price-decision-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        )}
        {error && <p className="text-sm text-status-error">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            {t("buttonsAndActions.cancel")}
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={isPending || ((!approved || isOwnProposal) && !reason.trim())}
          >
            {approved ? t("buttonsAndActions.approve") : t("buttonsAndActions.reject")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
