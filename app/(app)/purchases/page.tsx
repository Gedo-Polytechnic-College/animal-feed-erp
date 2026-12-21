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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t("menuManagement.purchaseList")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <PrintButton />
          <ExportCsvButton
            rows={purchaseList.map((p) => ({
              date: p.purchase_date,
              raw_material: materialById.get(p.raw_material_id) ?? "",
              supplier: supplierById.get(p.supplier_id) ?? "",
              kilograms: p.quantity_kg,
              status: p.status,
            }))}
            filename="purchases.csv"
            columns={[
              { key: "date", header: t("formLabels.date") },
              { key: "raw_material", header: t("formLabels.rawMaterial") },
              { key: "supplier", header: t("formLabels.supplier") },
              { key: "kilograms", header: t("formLabels.kilograms") },
              { key: "status", header: t("statusLabels.status") },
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
