"use client";

import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { QuantityUnit } from "@/lib/supabase/types";
import { convertQuantity, formatQuantityNumber, otherUnit } from "@/lib/units/quantity";

/**
 * The quantity input + kg/bags unit selector + live converted preview,
 * shared by the Wastage and Stock Adjustment request dialogs
 * (docs/proposals/wastage-units.md). bagWeightKg is the currently
 * selected item's own conversion factor (products.pack_kg or
 * raw_materials.bag_weight_kg) -- the preview here is for the user
 * only; the authoritative conversion happens server-side.
 */
export function QuantityUnitInput({
  idPrefix,
  quantityId,
  quantityLabel,
  quantity,
  onQuantityChange,
  unit,
  onUnitChange,
  bagWeightKg,
}: {
  idPrefix: string;
  /** Overrides the quantity input's id (defaults to `${idPrefix}-quantity`) -- for a field whose pre-existing id (e.g. "adj-counted") a caller must keep. */
  quantityId?: string;
  quantityLabel: string;
  quantity: string;
  onQuantityChange: (value: string) => void;
  unit: QuantityUnit;
  onUnitChange: (unit: QuantityUnit) => void;
  bagWeightKg: number;
}) {
  const t = useTranslations();
  const unitLabel = (u: QuantityUnit) => (u === "kg" ? t("app.unitKg") : t("app.unitBags"));
  const parsed = Number(quantity);
  const showPreview = quantity !== "" && Number.isFinite(parsed) && parsed > 0;
  const converted = showPreview ? convertQuantity(parsed, unit, bagWeightKg) : null;
  const other = otherUnit(unit);
  const resolvedQuantityId = quantityId ?? `${idPrefix}-quantity`;

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={resolvedQuantityId}>{quantityLabel} <span aria-hidden>*</span></Label>
      <div className="flex gap-2">
        <Input
          id={resolvedQuantityId}
          type="number"
          min="0"
          step="0.001"
          value={quantity}
          onChange={(e) => onQuantityChange(e.target.value)}
          className="flex-1"
        />
        <select
          id={`${idPrefix}-unit`}
          aria-label={t("app.quantityUnitLabel")}
          value={unit}
          onChange={(e) => onUnitChange(e.target.value as QuantityUnit)}
          className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
        >
          <option value="kg">{t("app.unitKg")}</option>
          <option value="bags">{t("app.unitBags")}</option>
        </select>
      </div>
      <p className="text-xs text-foreground/60">
        {t("app.bagWeightConversionHintLabel", { kg: formatQuantityNumber(bagWeightKg) })}
      </p>
      {converted && (
        <p className="text-xs text-foreground/60">
          {t("app.quantityWithConversionLabel", {
            entered: formatQuantityNumber(parsed),
            enteredUnit: unitLabel(unit),
            converted: formatQuantityNumber(other === "kg" ? converted.kg : converted.bags),
            convertedUnit: unitLabel(other),
          })}
        </p>
      )}
    </div>
  );
}
