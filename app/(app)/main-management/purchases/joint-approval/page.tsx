import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import type { Purchase, RawMaterial, Supplier } from "@/lib/supabase/types";

/** MM-04: purchases waiting for User 5's decision. */
export default async function JointPurchaseApprovalPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: purchases }, { data: materials }, { data: suppliers }] = await Promise.all([
    supabase.from("purchases").select("*").eq("status", "waiting_u5").order("created_at"),
    supabase.from("raw_materials").select("*"),
    supabase.from("suppliers").select("*"),
  ]);
  const list = (purchases as Purchase[] | null) ?? [];
  const materialsList = (materials as RawMaterial[] | null) ?? [];
  const suppliersList = (suppliers as Supplier[] | null) ?? [];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuMainManagement.jointPurchaseApproval")}</h1>
      {list.length === 0 ? (
        <EmptyState title={t("app.noPurchasesWaitingForYou")} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.rawMaterial")}</TableHead>
              <TableHead>{t("formLabels.supplier")}</TableHead>
              <TableHead>{t("formLabels.quantity")}</TableHead>
              <TableHead>{t("formLabels.totalPrice")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((p) => (
              <TableRow key={p.id}>
                <TableCell>{materialsList.find((m) => m.id === p.raw_material_id)?.name ?? "—"}</TableCell>
                <TableCell>{suppliersList.find((s) => s.id === p.supplier_id)?.name ?? "—"}</TableCell>
                <TableCell>{p.quantity_kg} kg</TableCell>
                <TableCell>{(p.quantity_kg * p.unit_price).toLocaleString()}</TableCell>
                <TableCell>
                  <Link href={`/purchases/${p.id}`} className="text-primary underline-offset-4 hover:underline">
                    {t("buttonsAndActions.viewDetails")}
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
