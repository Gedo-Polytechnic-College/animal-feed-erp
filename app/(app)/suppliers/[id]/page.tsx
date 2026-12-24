import { notFound } from "next/navigation";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { EthiopianDateDisplay } from "@/components/shared/ethiopian-date-display";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import { PURCHASE_STATUS_META } from "@/lib/purchases/status-labels";
import type { Purchase, RawMaterial, Supplier } from "@/lib/supabase/types";

type BadgeStatus = "neutral" | "pending" | "approved" | "error" | "restricted" | "info";

/** M-07: "Open a supplier for history." Purchase history (Phase 2). */
export default async function SupplierDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();
  const { data: supplier } = await supabase
    .from("suppliers")
    .select("*")
    .eq("id", id)
    .single();

  if (!supplier) notFound();
  const s = supplier as Supplier;

  const [{ data: purchases }, { data: materials }] = await Promise.all([
    supabase.from("purchases").select("*").eq("supplier_id", id).order("created_at", { ascending: false }),
    supabase.from("raw_materials").select("*"),
  ]);
  const purchaseList = (purchases as Purchase[] | null) ?? [];
  const materialsList = (materials as RawMaterial[] | null) ?? [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{s.name}</h1>
        <Badge status={s.active ? "approved" : "neutral"}>
          {s.active ? t("statusLabels.active") : t("statusLabels.inactive")}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("menuManagement.supplierInformation")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-xs text-foreground/60">{t("formLabels.phone")}</p>
            <p>{s.phone ?? "—"}</p>
          </div>
          <div>
            <p className="text-xs text-foreground/60">{t("formLabels.townLocation")}</p>
            <p>{s.town ?? "—"}</p>
          </div>
          <div>
            <p className="text-xs text-foreground/60">{t("formLabels.kebeleOrAddress")}</p>
            <p>{s.kebele ?? "—"}</p>
          </div>
          <div>
            <p className="text-xs text-foreground/60">{t("app.contactPerson")}</p>
            <p>{s.contact_person ?? "—"}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("app.purchaseHistoryTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {purchaseList.length === 0 ? (
            <EmptyState title={t("app.noPurchaseHistoryYet")} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("formLabels.date")}</TableHead>
                  <TableHead>{t("formLabels.rawMaterial")}</TableHead>
                  <TableHead>{t("formLabels.quantity")}</TableHead>
                  <TableHead>{t("formLabels.approvalStatus")}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {purchaseList.map((p) => {
                  const meta = PURCHASE_STATUS_META[p.status];
                  return (
                    <TableRow key={p.id}>
                      <TableCell><EthiopianDateDisplay value={p.purchase_date} language={locale} /></TableCell>
                      <TableCell>{materialsList.find((m) => m.id === p.raw_material_id)?.name ?? "—"}</TableCell>
                      <TableCell>{p.quantity_kg} kg</TableCell>
                      <TableCell><Badge status={meta.badge as BadgeStatus}>{t(meta.key)}</Badge></TableCell>
                      <TableCell>
                        <Link href={`/purchases/${p.id}`} className="text-primary underline-offset-4 hover:underline">
                          {t("buttonsAndActions.viewDetails")}
                        </Link>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
