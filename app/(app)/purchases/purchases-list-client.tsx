"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { EthiopianDateDisplay } from "@/components/shared/ethiopian-date-display";
import { formatDocNumber } from "@/lib/shared/doc-number";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import { PURCHASE_STATUS_META } from "@/lib/purchases/status-labels";
import type { Purchase, RawMaterial, Supplier } from "@/lib/supabase/types";

export function PurchasesListClient({
  purchases,
  materials,
  suppliers,
}: {
  purchases: Purchase[];
  materials: RawMaterial[];
  suppliers: Supplier[];
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [search, setSearch] = useState("");

  // Never fall back to the raw id -- id is only a UUID, meaningless to a
  // user, and distinguishable from a real name only by looking like one.
  const materialName = (id: string) => materials.find((m) => m.id === id)?.name ?? t("app.unknownRawMaterial");
  const supplierName = (id: string) => suppliers.find((s) => s.id === id)?.name ?? t("app.unknownSupplier");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return purchases;
    return purchases.filter((p) => {
      const material = materials.find((m) => m.id === p.raw_material_id)?.name ?? "";
      const supplier = suppliers.find((s) => s.id === p.supplier_id)?.name ?? "";
      return (
        material.toLowerCase().includes(q) ||
        supplier.toLowerCase().includes(q) ||
        formatDocNumber("P", p.purchase_no).toLowerCase().includes(q)
      );
    });
  }, [purchases, search, materials, suppliers]);

  if (purchases.length === 0) {
    return <EmptyState title={t("app.noPurchasesWaitingForYou")} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <Input
        placeholder={t("navigationGeneral.search")}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="max-w-xs"
      />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("formLabels.purchaseNo")}</TableHead>
            <TableHead>{t("formLabels.rawMaterial")}</TableHead>
            <TableHead>{t("formLabels.supplier")}</TableHead>
            <TableHead>{t("formLabels.quantity")}</TableHead>
            <TableHead>{t("formLabels.date")}</TableHead>
            <TableHead>{t("formLabels.approvalStatus")}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtered.map((p) => {
            const meta = PURCHASE_STATUS_META[p.status];
            return (
              <TableRow key={p.id}>
                <TableCell className="font-mono">{formatDocNumber("P", p.purchase_no)}</TableCell>
                <TableCell>{materialName(p.raw_material_id)}</TableCell>
                <TableCell>{supplierName(p.supplier_id)}</TableCell>
                <TableCell>{p.quantity_kg.toLocaleString()} kg</TableCell>
                <TableCell><EthiopianDateDisplay value={p.purchase_date} language={locale} /></TableCell>
                <TableCell>
                  <Badge status={meta.badge as "neutral" | "pending" | "approved" | "error" | "restricted"}>
                    {t(meta.key)}
                  </Badge>
                </TableCell>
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
    </div>
  );
}
