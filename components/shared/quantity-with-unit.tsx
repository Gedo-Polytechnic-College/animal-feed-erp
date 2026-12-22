"use client";

import { useTranslations } from "next-intl";
import type { QuantityUnit } from "@/lib/supabase/types";
import { convertQuantity, formatQuantityNumber, otherUnit } from "@/lib/units/quantity";

/**
 * Shows a wastage/stock-adjustment quantity the way the requester
 * actually entered it, with its conversion alongside, e.g.
 * "15 kg (~= 0.3 bags)". Falls back to the stored base quantity plus
 * its own (base) unit for a pre-existing row with no entered_quantity/
 * entered_unit (requested before this column existed).
 */
export function QuantityWithUnit({
  baseQuantity,
  baseUnit,
  enteredQuantity,
  enteredUnit,
  bagWeightKg,
}: {
  baseQuantity: number;
  baseUnit: QuantityUnit;
  enteredQuantity: number | null;
  enteredUnit: QuantityUnit | null;
  bagWeightKg: number;
}) {
  const t = useTranslations();
  const unitLabel = (unit: QuantityUnit) => (unit === "kg" ? t("app.unitKg") : t("app.unitBags"));

  if (enteredQuantity === null || enteredUnit === null) {
    return (
      <span>
        {formatQuantityNumber(baseQuantity)} {unitLabel(baseUnit)}
      </span>
    );
  }

  const converted = convertQuantity(enteredQuantity, enteredUnit, bagWeightKg);
  const other = otherUnit(enteredUnit);
  const convertedValue = other === "kg" ? converted.kg : converted.bags;

  return (
    <span>
      {t("app.quantityWithConversionLabel", {
        entered: formatQuantityNumber(enteredQuantity),
        enteredUnit: unitLabel(enteredUnit),
        converted: formatQuantityNumber(convertedValue),
        convertedUnit: unitLabel(other),
      })}
    </span>
  );
}
