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
import { useToast } from "@/hooks/use-toast";
import { requestStockAdjustment } from "@/lib/stock-adjustments/actions";
import type { RawMaterialName, Product, QuantityUnit } from "@/lib/supabase/types";

/** P-19/Q11: Production requests a raw-material or production-area
 * count; the Seller requests a seller-warehouse count. Only User 5 approves. */
export function RequestAdjustmentDialog({
  role,
  rawMaterials,
  products,
  open,
  onOpenChange,
}: {
  role: "production" | "seller";
  rawMaterials: RawMaterialName[];
  products: Product[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [itemType, setItemType] = useState<"raw_material" | "finished_goods">(role === "seller" ? "finished_goods" : "raw_material");
  const [rawMaterialId, setRawMaterialId] = useState(rawMaterials[0]?.id ?? "");
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [counted, setCounted] = useState("");
  const [unit, setUnit] = useState<QuantityUnit>(itemType === "raw_material" ? "kg" : "bags");
  const [reason, setReason] = useState("");
  const [countNote, setCountNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const location = role === "seller" ? "seller_warehouse" : "production_area";
  const bagWeightKg =
    itemType === "raw_material"
      ? rawMaterials.find((m) => m.id === rawMaterialId)?.bag_weight_kg ?? 100
      : products.find((p) => p.id === productId)?.pack_kg ?? 50;

  function handleItemTypeChange(next: "raw_material" | "finished_goods") {
    setItemType(next);
    setUnit(next === "raw_material" ? "kg" : "bags");
  }

  function reset() {
    setCounted("");
    setUnit(itemType === "raw_material" ? "kg" : "bags");
    setReason("");
    setCountNote("");
    setError(null);
  }

  function handleSubmit() {
    setError(null);
    startTransition(async () => {
      const result = await requestStockAdjustment({
        item_type: itemType,
        counted_quantity: Number(counted),
        unit,
        reason,
        count_note: countNote,
        raw_material_id: itemType === "raw_material" ? rawMaterialId : null,
        product_id: itemType === "finished_goods" ? productId : null,
        location: itemType === "finished_goods" ? location : null,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("app.adjustmentRequestSubmitted") });
      reset();
      onOpenChange(false);
      router.refresh();
    });
  }

  const canSubmit = counted !== "" && reason.trim() && countNote.trim() && (itemType === "raw_material" ? !!rawMaterialId : !!productId);

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); onOpenChange(v); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("menuProduction.stockAdjustments")}</DialogTitle>
          <DialogDescription>{t("app.adjustmentRequestDialogBody")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {role === "production" && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="adj-item-type">{t("app.itemTypeLabel")}</Label>
              <select
                id="adj-item-type"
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
              <Label htmlFor="adj-rm">{t("formLabels.rawMaterial")} <span aria-hidden>*</span></Label>
              <select
                id="adj-rm"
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
              <Label htmlFor="adj-product">{t("formLabels.product")} <span aria-hidden>*</span></Label>
              <select
                id="adj-product"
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
            idPrefix="adj"
            quantityId="adj-counted"
            quantityLabel={t("app.countedQuantityLabel")}
            quantity={counted}
            onQuantityChange={setCounted}
            unit={unit}
            onUnitChange={setUnit}
            bagWeightKg={bagWeightKg}
          />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="adj-reason">{t("formLabels.reason")} <span aria-hidden>*</span></Label>
            <Input id="adj-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="adj-count-note">{t("app.countNoteLabel")} <span aria-hidden>*</span></Label>
            <Input id="adj-count-note" value={countNote} onChange={(e) => setCountNote(e.target.value)} />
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
