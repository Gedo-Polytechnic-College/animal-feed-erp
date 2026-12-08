import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { ExportCsvButton } from "@/components/export/export-csv-button";
import { PrintButton } from "@/components/export/print-button";
import { PurchasesListClient } from "./purchases-list-client";
import type { Purchase, RawMaterial, Supplier } from "@/lib/supabase/types";

/** M-02: all purchases with approval and receipt status. */
export default async function PurchasesPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };
  const canCreatePurchase = profile?.role !== "auditor";

  const [{ data: purchases }, { data: materials }, { data: suppliers }] = await Promise.all([
    supabase.from("purchases").select("*").order("created_at", { ascending: false }),
    supabase.from("raw_materials").select("*"),
    supabase.from("suppliers").select("*"),
  ]);

  const purchaseList = (purchases as Purchase[] | null) ?? [];
  const materialList = (materials as RawMaterial[] | null) ?? [];
  const supplierList = (suppliers as Supplier[] | null) ?? [];
  const materialById = new Map(materialList.map((m) => [m.id, m.name]));
  const supplierById = new Map(supplierList.map((s) => [s.id, s.name]));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t("menuManagement.purchaseList")}</h1>
        <div className="flex items-center gap-2">
          <PrintButton />
          <ExportCsvButton
            rows={purchaseList}
            filename="purchases.csv"
            columns={[
              { header: t("formLabels.date"), value: (p: Purchase) => p.purchase_date },
              { header: t("formLabels.rawMaterial"), value: (p: Purchase) => materialById.get(p.raw_material_id) ?? "" },
              { header: t("formLabels.supplier"), value: (p: Purchase) => supplierById.get(p.supplier_id) ?? "" },
              { header: t("formLabels.kilograms"), value: (p: Purchase) => p.quantity_kg },
              { header: t("statusLabels.status"), value: (p: Purchase) => p.status },
            ]}
          />
          {canCreatePurchase && (
            <Button asChild data-no-print>
              <Link href="/purchases/new">{t("buttonsAndActions.createPurchase")}</Link>
            </Button>
          )}
        </div>
      </div>
      <PurchasesListClient
        purchases={purchaseList}
        materials={materialList}
        suppliers={supplierList}
      />
    </div>
  );
}
