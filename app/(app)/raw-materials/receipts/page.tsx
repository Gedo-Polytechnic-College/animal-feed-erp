import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import { EthiopianDateDisplay } from "@/components/shared/ethiopian-date-display";
import { PURCHASE_STATUS_META } from "@/lib/purchases/status-labels";
import type { Purchase, RawMaterial, RmReceipt } from "@/lib/supabase/types";

/** P-05: all receipts with purchased vs received quantity and approval status. */
export default async function ReceiptHistoryPage() {
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();

  const [{ data: receipts }, { data: purchases }, { data: materials }] = await Promise.all([
    supabase.from("rm_receipts").select("*").order("received_at", { ascending: false }).order("created_at", { ascending: false }),
    supabase.from("purchases").select("*"),
    supabase.from("raw_materials").select("*"),
  ]);

  const purchaseById = new Map((purchases as Purchase[] | null ?? []).map((p) => [p.id, p]));
  // Never fall back to the raw id -- id is only a UUID, meaningless to a
  // user, and distinguishable from a real name only by looking like one.
  const materialName = (id: string) =>
    (materials as RawMaterial[] | null ?? []).find((m) => m.id === id)?.name ?? t("app.unknownRawMaterial");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t("menuProduction.receipts")}</h1>
        <Button asChild>
          <Link href="/raw-materials/receipts/new">{t("buttonsAndActions.recordReceipt")}</Link>
        </Button>
      </div>

      {!receipts || receipts.length === 0 ? (
        <EmptyState title={t("app.noReceiptsYet")} actionLabel={t("buttonsAndActions.recordReceipt")} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.date")}</TableHead>
              <TableHead>{t("formLabels.rawMaterial")}</TableHead>
              <TableHead>{t("formLabels.receivedQuantity")}</TableHead>
              <TableHead>{t("formLabels.quantity")}</TableHead>
              <TableHead>{t("formLabels.approvalStatus")}</TableHead>
              <TableHead>{t("formLabels.vehiclePlateNumber")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(receipts as RmReceipt[]).map((r) => {
              const purchase = purchaseById.get(r.purchase_id);
              const meta = purchase ? PURCHASE_STATUS_META[purchase.status] : null;
              return (
                <TableRow key={r.id}>
                  <TableCell><EthiopianDateDisplay value={r.received_at} language={locale} /></TableCell>
                  <TableCell>{purchase ? materialName(purchase.raw_material_id) : "—"}</TableCell>
                  <TableCell>{r.received_qty_kg.toLocaleString()} kg</TableCell>
                  <TableCell>{purchase?.quantity_kg.toLocaleString() ?? "—"} kg</TableCell>
                  <TableCell>
                    {meta && <Badge status={meta.badge as "neutral" | "pending" | "approved" | "error" | "restricted"}>{t(meta.key)}</Badge>}
                  </TableCell>
                  <TableCell>{r.vehicle_plate ?? "—"}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
