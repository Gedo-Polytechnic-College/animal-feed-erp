import { getTranslations } from "next-intl/server";
import { ComingSoon } from "@/components/states/coming-soon";

/**
 * S-08 (Phase 4) isn't built yet. This literal route exists only so
 * Next.js doesn't match "/customers/debts" to the dynamic
 * "/customers/[id]" profile route added in Phase 1 -- a literal sibling
 * segment always wins over a dynamic one, so without this file the
 * profile page would render with id = "debts".
 */
export default async function CustomerDebtsComingSoon() {
  const t = await getTranslations();
  return <ComingSoon label={t("menuSeller.customerDebts")} />;
}

