"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FgQuantityBagsInput } from "@/components/shared/fg-quantity-bags-input";
import { EthiopianDatePicker } from "@/components/shared/ethiopian-date-picker";
import { useToast } from "@/hooks/use-toast";
import { sendTransfer } from "@/lib/transfers/actions";
import { formatQuantityNumber, isWholeBags } from "@/lib/units/quantity";
import { checkTransactionDate } from "@/lib/shared/transaction-date";
import { getAddisTodayIsoDate } from "@/lib/i18n/format-date";
import type { Product } from "@/lib/supabase/types";

type Line = { id: string; product_id: string; bags_sent: number | null };

/** P-12: send a finished-goods transfer to the seller warehouse. */
export function SendTransferClient({ products, maxBackdateDays }: { products: Product[]; maxBackdateDays: number }) {
  const t = useTranslations();
  const language = useLocale();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [lines, setLines] = useState<Line[]>(() => [{ id: crypto.randomUUID(), product_id: products[0]?.id ?? "", bags_sent: null }]);
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [note, setNote] = useState("");
  const [dispatchAt, setDispatchAt] = useState(getAddisTodayIsoDate());
  const [backdateReason, setBackdateReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showPartialConfirm, setShowPartialConfirm] = useState(false);
  const dateOk = checkTransactionDate(new Date(dispatchAt), backdateReason, { maxBackdateDays }).ok;

  function updateLine(i: number, patch: Partial<Line>) {
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }
  function addLine() {
    setLines((prev) => [...prev, { id: crypto.randomUUID(), product_id: products[0]?.id ?? "", bags_sent: null }]);
  }
  function removeLine(i: number) {
    setLines((prev) => prev.filter((_, idx) => idx !== i));
  }

  function partialBagLines() {
    return lines.filter((l) => l.bags_sent !== null && !isWholeBags(l.bags_sent));
  }

  function handleSubmit() {
    if (!canSubmit) return;
    if (partialBagLines().length > 0) {
      setShowPartialConfirm(true);
      return;
    }
    doSubmit();
  }

  function doSubmit() {
    setError(null);
    startTransition(async () => {
      const result = await sendTransfer({
        lines: lines.map((l) => ({ product_id: l.product_id, bags_sent: l.bags_sent as number })),
        vehicle_plate: vehiclePlate || null,
        note: note || null,
        dispatch_at: dispatchAt,
        backdate_reason: backdateReason || undefined,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("menuProduction.createTransfer") });
      router.push(`/transfers/${result.id}`);
    });
  }

  const canSubmit = lines.every((l) => l.product_id && l.bags_sent !== null && l.bags_sent > 0) && dateOk;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("menuProduction.createTransfer")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-3">
          {lines.map((line, i) => (
            <div key={line.id} className="flex flex-wrap items-end gap-2">
              <div className="flex flex-col gap-1.5">
                <Label>{t("formLabels.product")}</Label>
                <select
                  value={line.product_id}
                  onChange={(e) => updateLine(i, { product_id: e.target.value })}
                  className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <FgQuantityBagsInput
                idPrefix={`transfer-line-${i}`}
                label={t("formLabels.bags")}
                packKg={products.find((p) => p.id === line.product_id)?.pack_kg ?? 50}
                minKg={1}
                onBagsChange={(bags) => updateLine(i, { bags_sent: bags })}
              />
              {lines.length > 1 && (
                <Button variant="outline" size="sm" onClick={() => removeLine(i)}>
                  {t("buttonsAndActions.remove")}
                </Button>
              )}
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={addLine} className="self-start">
            {t("buttonsAndActions.add")}
          </Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="transfer-vehicle">{t("formLabels.vehiclePlateNumber")}</Label>
            <Input id="transfer-vehicle" value={vehiclePlate} onChange={(e) => setVehiclePlate(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="transfer-note">{t("formLabels.notes")}</Label>
            <Input id="transfer-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="transfer-date">{t("formLabels.date")}</Label>
            <EthiopianDatePicker
              id="transfer-date"
              value={dispatchAt}
              onChange={setDispatchAt}
              language={language}
              mode="backdate"
              maxBackdateDays={maxBackdateDays}
              reason={backdateReason}
              onReasonChange={setBackdateReason}
            />
          </div>
        </div>

        {error && <p className="text-sm text-status-error">{error}</p>}

        <Button onClick={handleSubmit} disabled={isPending || !canSubmit} className="self-start">
          {t("buttonsAndActions.submit")}
        </Button>
      </CardContent>

      <Dialog open={showPartialConfirm} onOpenChange={setShowPartialConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("app.partialBagConfirmTitle")}</DialogTitle>
            <DialogDescription asChild>
              <div className="flex flex-col gap-1">
                {partialBagLines().map((l) => {
                  const packKg = products.find((p) => p.id === l.product_id)?.pack_kg ?? 50;
                  const kg = (l.bags_sent as number) * packKg;
                  return (
                    <p key={l.id}>
                      {t("app.partialBagConfirmLabel", { kg: formatQuantityNumber(kg), bags: formatQuantityNumber(l.bags_sent as number) })}
                    </p>
                  );
                })}
              </div>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPartialConfirm(false)} disabled={isPending}>
              {t("buttonsAndActions.cancel")}
            </Button>
            <Button onClick={() => { setShowPartialConfirm(false); doSubmit(); }} disabled={isPending}>
              {t("buttonsAndActions.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
