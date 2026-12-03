import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import { PAYMENT_STATUS_META, OVERPAID_LABEL_META } from "@/lib/purchases/status-labels";
import type { PurchasePayable, RawMaterial, Supplier } from "@/lib/supabase/types";

type BadgeStatus = "neutral" | "pending" | "approved" | "error" | "restricted" | "info";

/** Q3: a separate liability view for User 5 -- never part of Cash and Bank (C39). */
export default async function SupplierPayablesPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const [{ data: payables }, { data: materials }, { data: suppliers }] = await Promise.all([
    supabase.from("purchase_payables").select("*").order("purchase_id"),
    supabase.from("raw_materials").select("*"),
    supabase.from("suppliers").select("*"),
  ]);

  const list = ((payables as PurchasePayable[] | null) ?? []).filter(
    (p) => p.balance > 0 || p.overpaid_amount > 0,
  );
  const materialsList = (materials as RawMaterial[] | null) ?? [];
  const suppliersList = (suppliers as Supplier[] | null) ?? [];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("app.payablesTitle")}</h1>
      {list.length === 0 ? (
        <EmptyState title={t("app.noPayablesYet")} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.supplier")}</TableHead>
              <TableHead>{t("formLabels.rawMaterial")}</TableHead>
              <TableHead>{t("formLabels.amountOwed")}</TableHead>
              <TableHead>{t("formLabels.amountPaid")}</TableHead>
              <TableHead>{t("formLabels.balanceOwed")}</TableHead>
              <TableHead>{t("statusLabels.paid")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((p) => (
              <TableRow key={p.purchase_id}>
                <TableCell>{suppliersList.find((s) => s.id === p.supplier_id)?.name ?? "—"}</TableCell>
                <TableCell>{materialsList.find((m) => m.id === p.raw_material_id)?.name ?? "—"}</TableCell>
                <TableCell>{p.amount_owed.toLocaleString()}</TableCell>
                <TableCell>{p.amount_paid.toLocaleString()}</TableCell>
                <TableCell>{p.balance.toLocaleString()}</TableCell>
                <TableCell className="flex flex-col gap-1">
                  <Badge status={PAYMENT_STATUS_META[p.payment_status].badge as BadgeStatus}>
                    {t(PAYMENT_STATUS_META[p.payment_status].key)}
                  </Badge>
                  {p.overpaid_label && (
                    <Badge status={OVERPAID_LABEL_META[p.overpaid_label].badge as BadgeStatus}>
                      {t(OVERPAID_LABEL_META[p.overpaid_label].key)}: {p.overpaid_amount.toLocaleString()}
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  <Link href={`/purchases/${p.purchase_id}`} className="text-primary underline-offset-4 hover:underline">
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
