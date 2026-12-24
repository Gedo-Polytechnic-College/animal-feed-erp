"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { EthiopianDateDisplay } from "@/components/shared/ethiopian-date-display";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import { QuantityWithUnit } from "@/components/shared/quantity-with-unit";
import { baseUnitForItemType } from "@/lib/units/quantity";
import { RequestWastageDialog } from "./request-wastage-dialog";
import type { WastageRecord, RawMaterialName, Product } from "@/lib/supabase/types";

const STATUS_BADGE = { pending: "pending", approved: "approved", rejected: "error" } as const;

export function WastageListClient({
  role,
  records,
  rawMaterials,
  products,
  maxBackdateDays,
}: {
  role: "production" | "seller";
  records: WastageRecord[];
  rawMaterials: RawMaterialName[];
  products: Product[];
  maxBackdateDays: number;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const rmById = new Map(rawMaterials.map((m) => [m.id, m]));
  const productById = new Map(products.map((p) => [p.id, p]));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button onClick={() => setOpen(true)}>{t("app.requestWastageLabel")}</Button>
      </div>

      <Card>
        <CardContent className="pt-6">
          {records.length === 0 ? (
            <EmptyState title={t("app.noWastageRecordsYet")} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("formLabels.date")}</TableHead>
                  <TableHead>{t("app.itemTypeLabel")}</TableHead>
                  <TableHead>{t("app.quantityLabel")}</TableHead>
                  <TableHead>{t("formLabels.reason")}</TableHead>
                  <TableHead>{t("statusLabels.status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {records.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell><EthiopianDateDisplay value={r.wastage_date} language={locale} /></TableCell>
                    <TableCell>
                      {r.item_type === "raw_material"
                        ? rmById.get(r.raw_material_id ?? "")?.name ?? t("app.unknownRawMaterial")
                        : productById.get(r.product_id ?? "")?.name}
                      {r.location && <Badge status="neutral" className="ml-1">{t(`app.location.${r.location}`)}</Badge>}
                    </TableCell>
                    <TableCell>
                      <QuantityWithUnit
                        baseQuantity={r.quantity}
                        baseUnit={baseUnitForItemType(r.item_type)}
                        enteredQuantity={r.entered_quantity}
                        enteredUnit={r.entered_unit}
                        bagWeightKg={
                          r.item_type === "raw_material"
                            ? rmById.get(r.raw_material_id ?? "")?.bag_weight_kg ?? 100
                            : productById.get(r.product_id ?? "")?.pack_kg ?? 50
                        }
                      />
                    </TableCell>
                    <TableCell>{t(`app.wastageReason.${r.reason}`)}</TableCell>
                    <TableCell>
                      <Badge status={STATUS_BADGE[r.status]}>{t(`statusLabels.${r.status}`)}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <RequestWastageDialog
        role={role}
        rawMaterials={rawMaterials}
        products={products}
        open={open}
        onOpenChange={setOpen}
        language={locale}
        maxBackdateDays={maxBackdateDays}
      />
    </div>
  );
}
