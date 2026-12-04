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
import { confirmTransferReceipt } from "@/lib/transfers/actions";

/** S-17. Q13: exact match, or a count mismatch with a required note --
 * never a partial or excess receipt. */
export function ConfirmReceiptDialog({
  transferId,
  open,
  onOpenChange,
}: {
  transferId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [matches, setMatches] = useState<boolean | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setMatches(null);
    setNote("");
    setError(null);
  }

  function handleSubmit() {
    if (matches === null) return;
    setError(null);
    startTransition(async () => {
      const result = await confirmTransferReceipt({ transfer_id: transferId, matches, mismatch_note: matches ? null : note });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: matches ? t("app.transferConfirmedMatch") : t("app.transferCountMismatchRecorded") });
      reset();
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); onOpenChange(v); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("app.confirmReceiptTitle")}</DialogTitle>
          <DialogDescription>{t("app.confirmReceiptBody")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex gap-2">
            <Button variant={matches === true ? "default" : "outline"} onClick={() => setMatches(true)}>
              {t("app.countMatchesLabel")}
            </Button>
            <Button variant={matches === false ? "default" : "outline"} onClick={() => setMatches(false)}>
              {t("app.countDoesNotMatchLabel")}
            </Button>
          </div>
          {matches === false && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="mismatch-note">{t("formLabels.notes")} <span aria-hidden>*</span></Label>
              <Input id="mismatch-note" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          )}
          {error && <p className="text-sm text-status-error">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            {t("buttonsAndActions.cancel")}
          </Button>
          <Button onClick={handleSubmit} disabled={isPending || matches === null || (matches === false && !note.trim())}>
            {t("buttonsAndActions.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
