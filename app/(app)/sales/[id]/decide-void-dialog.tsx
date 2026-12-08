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
import { decideVoid } from "@/lib/sales/actions";

/** MM-29, Q12: only User 5 decides a void request. decide_void requires
 * an override reason whenever User 5 is also who requested the void --
 * for approval or rejection alike -- so isOwnRequest gates this
 * regardless of `approved`. */
export function DecideVoidDialog({
  voidRequestId,
  approved,
  isOwnRequest,
  open,
  onOpenChange,
}: {
  voidRequestId: string;
  approved: boolean;
  isOwnRequest: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [reason, setReason] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  function handleConfirm() {
    setError(null);
    startTransition(async () => {
      const result = await decideVoid({
        void_request_id: voidRequestId,
        approved,
        decision_reason: reason,
        override_reason: isOwnRequest ? overrideReason : null,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("app.voidDecisionRecorded") });
      setReason("");
      setOverrideReason("");
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) { setReason(""); setOverrideReason(""); } onOpenChange(v); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{approved ? t("buttonsAndActions.approve") : t("buttonsAndActions.reject")}</DialogTitle>
          <DialogDescription>
            {isOwnRequest ? t("app.voidOverrideReasonBody") : t("app.voidDecisionDialogBody")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="void-decision-reason">{t("formLabels.reason")} <span aria-hidden>*</span></Label>
          <Input id="void-decision-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        {isOwnRequest && <OverrideReasonField value={overrideReason} onChange={setOverrideReason} id="void-override-reason" />}
        {error && <p className="text-sm text-status-error">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            {t("buttonsAndActions.cancel")}
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={isPending || !reason.trim() || (isOwnRequest && !overrideReason.trim())}
          >
            {approved ? t("buttonsAndActions.approve") : t("buttonsAndActions.reject")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
