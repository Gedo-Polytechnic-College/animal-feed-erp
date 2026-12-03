import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { MyPurchasesClient } from "./my-purchases-client";
import type { Purchase, RawMaterial, Supplier } from "@/lib/supabase/types";

/** M-05: User 4's drafts and purchases waiting for User 5. */
export default async function MyPurchasesPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();

  const [{ data: purchases }, { data: materials }, { data: suppliers }] = await Promise.all([
    supabase.from("purchases").select("*").eq("created_by", auth.user?.id ?? "").order("created_at", { ascending: false }),
    supabase.from("raw_materials").select("*"),
    supabase.from("suppliers").select("*"),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuManagement.mySubmittedPurchases")}</h1>
      <MyPurchasesClient
        purchases={(purchases as Purchase[] | null) ?? []}
        materials={(materials as RawMaterial[] | null) ?? []}
        suppliers={(suppliers as Supplier[] | null) ?? []}
      />
    </div>
  );
}
