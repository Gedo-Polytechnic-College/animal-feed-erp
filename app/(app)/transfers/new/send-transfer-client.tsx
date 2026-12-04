"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { sendTransfer } from "@/lib/transfers/actions";
import type { Product } from "@/lib/supabase/types";

type Line = { product_id: string; bags_sent: string };

/** P-12: send a finished-goods transfer to the seller warehouse. */
export function SendTransferClient({ products }: { products: Product[] }) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [lines, setLines] = useState<Line[]>([{ product_id: products[0]?.id ?? "", bags_sent: "" }]);
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  function updateLine(i: number, patch: Partial<Line>) {
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }
  function addLine() {
    setLines((prev) => [...prev, { product_id: products[0]?.id ?? "", bags_sent: "" }]);
  }
  function removeLine(i: number) {
    setLines((prev) => prev.filter((_, idx) => idx !== i));
  }

  function handleSubmit() {
    setError(null);
    startTransition(async () => {
      const result = await sendTransfer({
        lines: lines.map((l) => ({ product_id: l.product_id, bags_sent: Number(l.bags_sent) })),
        vehicle_plate: vehiclePlate || null,
        note: note || null,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("menuProduction.createTransfer") });
      router.push(`/transfers/${result.id}`);
    });
  }

  const canSubmit = lines.every((l) => l.product_id && Number(l.bags_sent) > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("menuProduction.createTransfer")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-3">
          {lines.map((line, i) => (
            <div key={i} className="flex flex-wrap items-end gap-2">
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
              <div className="flex flex-col gap-1.5">
                <Label>{t("formLabels.bags")}</Label>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={line.bags_sent}
                  onChange={(e) => updateLine(i, { bags_sent: e.target.value })}
                  className="w-28"
                />
              </div>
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
        </div>

        {error && <p className="text-sm text-status-error">{error}</p>}

        <Button onClick={handleSubmit} disabled={isPending || !canSubmit} className="self-start">
          {t("buttonsAndActions.submit")}
        </Button>
      </CardContent>
    </Card>
  );
}
