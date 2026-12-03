"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import { PURCHASE_STATUS_META } from "@/lib/purchases/status-labels";
import type { Purchase, RawMaterial, Supplier } from "@/lib/supabase/types";

type BadgeStatus = "neutral" | "pending" | "approved" | "error" | "restricted" | "info";

function Rows({ purchases, materials, suppliers, t }: {
  purchases: Purchase[];
  materials: RawMaterial[];
  suppliers: Supplier[];
  t: ReturnType<typeof useTranslations>;
}) {
  if (purchases.length === 0) return <EmptyState title={t("app.noPurchasesWaitingForYou")} />;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("formLabels.rawMaterial")}</TableHead>
          <TableHead>{t("formLabels.supplier")}</TableHead>
          <TableHead>{t("formLabels.quantity")}</TableHead>
          <TableHead>{t("formLabels.approvalStatus")}</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {purchases.map((p) => {
          const meta = PURCHASE_STATUS_META[p.status];
          return (
            <TableRow key={p.id}>
              <TableCell>{materials.find((m) => m.id === p.raw_material_id)?.name ?? "—"}</TableCell>
              <TableCell>{suppliers.find((s) => s.id === p.supplier_id)?.name ?? "—"}</TableCell>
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
  );
}

export function PurchaseManagementClient({ purchases, materials, suppliers }: {
  purchases: Purchase[];
  materials: RawMaterial[];
  suppliers: Supplier[];
}) {
  const t = useTranslations();
  const inProgress = purchases.filter((p) => !["fully_approved", "rejected"].includes(p.status));
  const completed = purchases.filter((p) => ["fully_approved", "rejected"].includes(p.status));

  return (
    <Tabs defaultValue="inProgress">
      <TabsList>
        <TabsTrigger value="inProgress">{t("menuMainManagement.inProgress")} ({inProgress.length})</TabsTrigger>
        <TabsTrigger value="completed">{t("menuMainManagement.completed")} ({completed.length})</TabsTrigger>
      </TabsList>
      <TabsContent value="inProgress"><Rows purchases={inProgress} materials={materials} suppliers={suppliers} t={t} /></TabsContent>
      <TabsContent value="completed"><Rows purchases={completed} materials={materials} suppliers={suppliers} t={t} /></TabsContent>
    </Tabs>
  );
}
