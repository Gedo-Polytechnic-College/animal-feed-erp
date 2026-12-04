"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmationDialog } from "@/components/states/confirmation-dialog";
import { useToast } from "@/hooks/use-toast";
import { addTransferFindings, decideTransferCase } from "@/lib/transfers/actions";
import type { TransferCase } from "@/lib/supabase/types";

/** P-13/MM-29: Production records findings on a count-mismatch case;
 * only User 5 decides -- cancel_and_return is the only decision (Q13). */
export function TransferDetailClient({
  transferCase,
  canAddFindings,
  canDecide,
}: {
  transferCase: TransferCase;
  canAddFindings: boolean;
  canDecide: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [findings, setFindings] = useState("");
  const [decisionReason, setDecisionReason] = useState("");
  const [confirmDecide, setConfirmDecide] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleAddFindings() {
    setError(null);
    startTransition(async () => {
      const result = await addTransferFindings({ transfer_case_id: transferCase.id, findings });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("app.findingsRecorded") });
      router.refresh();
    });
  }

  function handleDecide() {
    setError(null);
    startTransition(async () => {
      const result = await decideTransferCase({ transfer_case_id: transferCase.id, decision_reason: decisionReason });
      if ("error" in result) {
        setError(result.error);
        setConfirmDecide(false);
        return;
      }
      setConfirmDecide(false);
      toast({ title: t("app.transferCaseDecided") });
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">{t("app.transferCaseTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <p>{t("app.sellerNoteLabel")}: {transferCase.seller_note}</p>

        {transferCase.findings ? (
          <p>{t("app.findingsLabel")}: {transferCase.findings}</p>
        ) : canAddFindings ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="findings">{t("app.findingsLabel")} <span aria-hidden>*</span></Label>
            <Input id="findings" value={findings} onChange={(e) => setFindings(e.target.value)} />
            <Button size="sm" className="self-start" onClick={handleAddFindings} disabled={isPending || !findings.trim()}>
              {t("buttonsAndActions.submit")}
            </Button>
          </div>
        ) : null}

        {transferCase.status === "open" && canDecide && (
          <div className="flex flex-col gap-1.5 border-t border-border pt-4">
            <Label htmlFor="decision-reason">{t("formLabels.reason")} <span aria-hidden>*</span></Label>
            <Input id="decision-reason" value={decisionReason} onChange={(e) => setDecisionReason(e.target.value)} />
            <p className="text-foreground/60">{t("app.cancelAndReturnOnlyNote")}</p>
            <Button size="sm" className="self-start" onClick={() => setConfirmDecide(true)} disabled={isPending || !decisionReason.trim()}>
              {t("app.cancelAndReturnLabel")}
            </Button>
          </div>
        )}

        {transferCase.status === "resolved" && (
          <p className="text-foreground/60">{t("app.decisionReasonLabel")}: {transferCase.decision_reason}</p>
        )}

        {error && <p className="text-status-error">{error}</p>}
      </CardContent>

      <ConfirmationDialog
        open={confirmDecide}
        onOpenChange={setConfirmDecide}
        title={t("app.cancelAndReturnLabel")}
        description={t("app.cancelAndReturnConfirmBody")}
        confirmLabel={t("app.cancelAndReturnLabel")}
        cancelLabel={t("buttonsAndActions.cancel")}
        onConfirm={handleDecide}
        confirming={isPending}
      />
    </Card>
  );
}
