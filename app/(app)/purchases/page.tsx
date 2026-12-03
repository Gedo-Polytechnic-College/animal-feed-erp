import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { PurchasesListClient } from "./purchases-list-client";
import type { Purchase, RawMaterial, Supplier } from "@/lib/supabase/types";

/** M-02: all purchases with approval and receipt status. */
export default async function PurchasesPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: purchases }, { data: materials }, { data: suppliers }] = await Promise.all([
    supabase.from("purchases").select("*").order("created_at", { ascending: false }),
    supabase.from("raw_materials").select("*"),
    supabase.from("suppliers").select("*"),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t("menuManagement.purchaseList")}</h1>
        <Button asChild>
          <Link href="/purchases/new">{t("buttonsAndActions.createPurchase")}</Link>
        </Button>
      </div>
      <PurchasesListClient
        purchases={(purchases as Purchase[] | null) ?? []}
        materials={(materials as RawMaterial[] | null) ?? []}
        suppliers={(suppliers as Supplier[] | null) ?? []}
      />
    </div>
  );
}
