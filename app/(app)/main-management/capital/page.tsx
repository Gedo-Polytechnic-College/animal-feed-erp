import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { CapitalClient } from "./capital-client";
import type { CapitalMovement } from "@/lib/supabase/types";

/** MM-16: Main Admin only. Approved 5B-1 plan, decision 3 -- structure
 * only (no approval/repayment workflow for loans yet), and the
 * user's correction drops "transfer between accounts" (cash and bank
 * are tracked together as one account, decision 8). */
export default async function CapitalPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const { data: movements } = await supabase
    .from("capital_movements")
    .select("*")
    .order("movement_date", { ascending: false })
    .order("created_at", { ascending: false });

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuMainManagement.capitalManagement")}</h1>
      <CapitalClient movements={(movements as CapitalMovement[] | null) ?? []} />
    </div>
  );
}
