import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { PurchaseManagementClient } from "./purchase-management-client";
import type { Purchase, RawMaterial, Supplier } from "@/lib/supabase/types";

/** MM-03: In Progress and Completed tabs, for User 5. */
export default async function PurchaseManagementPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: purchases }, { data: materials }, { data: suppliers }] = await Promise.all([
    supabase.from("purchases").select("*").order("created_at", { ascending: false }),
    supabase.from("raw_materials").select("*"),
    supabase.from("suppliers").select("*"),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuMainManagement.purchaseManagement")}</h1>
      <PurchaseManagementClient
        purchases={(purchases as Purchase[] | null) ?? []}
        materials={(materials as RawMaterial[] | null) ?? []}
        suppliers={(suppliers as Supplier[] | null) ?? []}
      />
    </div>
  );
}
