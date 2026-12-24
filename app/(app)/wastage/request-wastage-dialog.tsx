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
import { QuantityUnitInput } from "@/components/shared/quantity-unit-input";
import { EthiopianDatePicker } from "@/components/shared/ethiopian-date-picker";
import { useToast } from "@/hooks/use-toast";
import { requestWastage } from "@/lib/wastage/actions";
import { checkTransactionDate } from "@/lib/shared/transaction-date";
import { getAddisTodayIsoDate } from "@/lib/i18n/format-date";
import type { RawMaterialName, Product, WastageReason, QuantityUnit } from "@/lib/supabase/types";

const REASONS: WastageReason[] = ["moisture_mould", "rodents_pests", "torn_bag", "expired", "other"];

/** Phase 7A item 4: Production requests a raw-material or
 * production-area write-off; the Seller requests a seller-warehouse
 * write-off. Only Main Admin approves. */
export function RequestWastageDialog({
  role,
  rawMaterials,
  products,
  open,
  onOpenChange,
  language,
  maxBackdateDays,
}: {
  role: "production" | "seller";
  rawMaterials: RawMaterialName[];
  products: Product[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  language: string;
  maxBackdateDays: number;
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [itemType, setItemType] = useState<"raw_material" | "finished_goods">(role === "seller" ? "finished_goods" : "raw_material");
  const [rawMaterialId, setRawMaterialId] = useState(rawMaterials[0]?.id ?? "");
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState<QuantityUnit>(itemType === "raw_material" ? "kg" : "bags");
  const [reason, setReason] = useState<WastageReason>("moisture_mould");
  const [note, setNote] = useState("");
  const [wastageDate, setWastageDate] = useState(getAddisTodayIsoDate());
  const [backdateReason, setBackdateReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const dateOk = checkTransactionDate(new Date(wastageDate), backdateReason, { maxBackdateDays }).ok;

  const location = role === "seller" ? "seller_warehouse" : "production_area";
  const noteRequired = reason === "other";
  const bagWeightKg =
    itemType === "raw_material"
      ? rawMaterials.find((m) => m.id === rawMaterialId)?.bag_weight_kg ?? 100
      : products.find((p) => p.id === productId)?.pack_kg ?? 50;

  function handleItemTypeChange(next: "raw_material" | "finished_goods") {
    setItemType(next);
    setUnit(next === "raw_material" ? "kg" : "bags");
  }

  function reset() {
    setQuantity("");
    setUnit(itemType === "raw_material" ? "kg" : "bags");
    setReason("moisture_mould");
    setNote("");
    setWastageDate(getAddisTodayIsoDate());
    setBackdateReason("");
    setError(null);
  }

  function handleSubmit() {
    setError(null);
    startTransition(async () => {
      const result = await requestWastage({
        item_type: itemType,
        quantity: Number(quantity),
        unit,
        reason,
        note: note || null,
        raw_material_id: itemType === "raw_material" ? rawMaterialId : null,
        product_id: itemType === "finished_goods" ? productId : null,
        location: itemType === "finished_goods" ? location : null,
        wastage_date: wastageDate,
        backdate_reason: backdateReason || undefined,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("app.wastageRequestSubmitted") });
      reset();
      onOpenChange(false);
      router.refresh();
    });
  }

  const canSubmit =
    quantity !== "" &&
    Number(quantity) > 0 &&
    (!noteRequired || note.trim()) &&
    (itemType === "raw_material" ? !!rawMaterialId : !!productId) &&
    dateOk;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); onOpenChange(v); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("menuProduction.wastage")}</DialogTitle>
          <DialogDescription>{t("app.wastageRequestDialogBody")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {role === "production" && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wst-item-type">{t("app.itemTypeLabel")}</Label>
              <select
                id="wst-item-type"
                value={itemType}
                onChange={(e) => handleItemTypeChange(e.target.value as "raw_material" | "finished_goods")}
                className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
              >
                <option value="raw_material">{t("formLabels.rawMaterial")}</option>
                <option value="finished_goods">{t("formLabels.product")}</option>
              </select>
            </div>
          )}
          {itemType === "raw_material" ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wst-rm">{t("formLabels.rawMaterial")} <span aria-hidden>*</span></Label>
              <select
                id="wst-rm"
                value={rawMaterialId}
                onChange={(e) => setRawMaterialId(e.target.value)}
                className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
              >
                {rawMaterials.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wst-product">{t("formLabels.product")} <span aria-hidden>*</span></Label>
              <select
                id="wst-product"
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
          )}
          <QuantityUnitInput
            idPrefix="wst"
            quantityLabel={t("app.quantityLabel")}
            quantity={quantity}
            onQuantityChange={setQuantity}
            unit={unit}
            onUnitChange={setUnit}
            bagWeightKg={bagWeightKg}
          />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wst-reason">{t("formLabels.reason")} <span aria-hidden>*</span></Label>
            <select
              id="wst-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value as WastageReason)}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              {REASONS.map((r) => (
                <option key={r} value={r}>{t(`app.wastageReason.${r}`)}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wst-note">{t("formLabels.notes")} {noteRequired && <span aria-hidden>*</span>}</Label>
            <Input id="wst-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wst-date">{t("formLabels.date")}</Label>
            <EthiopianDatePicker
              id="wst-date"
              value={wastageDate}
              onChange={setWastageDate}
              language={language}
              mode="backdate"
              maxBackdateDays={maxBackdateDays}
              reason={backdateReason}
              onReasonChange={setBackdateReason}
            />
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
