import { getTranslations } from "next-intl/server";
import { convertQuantity, formatQuantityNumber } from "@/lib/units/quantity";

/**
 * Shows a finished-goods bags figure with its kg equivalent alongside,
 * e.g. "590 kg (= 11.80 bags)" (docs/proposals/stages-and-kg.md, part
 * 2) -- bags stays the stored/authoritative figure everywhere
 * (commission, prices, FIFO, reports); this is a display-only addition.
 * A server component (no "use client") so it drops into existing
 * server-rendered pages/tables without converting them to client
 * components; `FgQuantityDisplayClient` below covers the few that are
 * already client components.
 */
export async function FgQuantityDisplay({ bags, packKg }: { bags: number; packKg: number }) {
  const t = await getTranslations();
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
