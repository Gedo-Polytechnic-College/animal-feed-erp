"use client";

import { useTranslations } from "next-intl";
import { convertQuantity, formatQuantityNumber } from "@/lib/units/quantity";

/** Client-component counterpart of `FgQuantityDisplay` -- same "{kg} kg
 * (= {bags} bags)" rendering, for the few call sites that are already
 * client components and can't use that one's `getTranslations`. */
export function FgQuantityDisplayClient({ bags, packKg }: { bags: number; packKg: number }) {
  const t = useTranslations();
  const kg = convertQuantity(bags, "bags", packKg).kg;
  return (
    <span>
      {t("app.quantityEqualsLabel", {
        primary: formatQuantityNumber(kg),
        primaryUnit: t("app.unitKg"),
        secondary: formatQuantityNumber(bags),
        secondaryUnit: t("app.unitBags"),
      })}
    </span>
  );
}
