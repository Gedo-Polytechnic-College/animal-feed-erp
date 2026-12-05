"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { formatDocNumber } from "@/lib/shared/doc-number";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import { PURCHASE_STATUS_META } from "@/lib/purchases/status-labels";
import type { Purchase, RawMaterial, Supplier } from "@/lib/supabase/types";

type BadgeStatus = "neutral" | "pending" | "approved" | "error" | "restricted" | "info";

function PurchaseTable({ purchases, materials, suppliers, t }: {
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
          <TableHead>{t("formLabels.purchaseNo")}</TableHead>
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
              <TableCell className="font-mono">{formatDocNumber("P", p.purchase_no)}</TableCell>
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

export function MyPurchasesClient({ purchases, materials, suppliers }: {
  purchases: Purchase[];
  materials: RawMaterial[];
  suppliers: Supplier[];
}) {
  const t = useTranslations();
  const drafts = purchases.filter((p) => p.status === "draft");
  const waiting = purchases.filter((p) => p.status === "waiting_u5" || p.status === "waiting_u4");
  const rejected = purchases.filter((p) => p.status === "rejected" || p.status === "rejected_goods_held");

  return (
    <Tabs defaultValue="waiting">
      <TabsList>
        <TabsTrigger value="drafts">{t("app.myPurchasesDraftsTab")} ({drafts.length})</TabsTrigger>
        <TabsTrigger value="waiting">{t("app.myPurchasesWaitingTab")} ({waiting.length})</TabsTrigger>
        <TabsTrigger value="rejected">{t("app.myPurchasesRejectedTab")} ({rejected.length})</TabsTrigger>
      </TabsList>
      <TabsContent value="drafts"><PurchaseTable purchases={drafts} materials={materials} suppliers={suppliers} t={t} /></TabsContent>
      <TabsContent value="waiting"><PurchaseTable purchases={waiting} materials={materials} suppliers={suppliers} t={t} /></TabsContent>
      <TabsContent value="rejected"><PurchaseTable purchases={rejected} materials={materials} suppliers={suppliers} t={t} /></TabsContent>
    </Tabs>
  );
}
