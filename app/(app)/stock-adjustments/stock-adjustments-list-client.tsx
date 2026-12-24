"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/lib/i18n/format-date";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import { QuantityWithUnit } from "@/components/shared/quantity-with-unit";
import { baseUnitForItemType } from "@/lib/units/quantity";
import { RequestAdjustmentDialog } from "./request-adjustment-dialog";
import type { StockAdjustment, RawMaterialName, Product } from "@/lib/supabase/types";

const STATUS_BADGE = { pending: "pending", approved: "approved", rejected: "error" } as const;

export function StockAdjustmentsListClient({
  role,
  canRequest,
  adjustments,
  rawMaterials,
  products,
}: {
  role: "production" | "seller";
  canRequest: boolean;
  adjustments: StockAdjustment[];
  rawMaterials: RawMaterialName[];
  products: Product[];
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const rmById = new Map(rawMaterials.map((m) => [m.id, m]));
  const productById = new Map(products.map((p) => [p.id, p]));

  return (
    <div className="flex flex-col gap-4">
      {canRequest && (
        <div className="flex justify-end">
          <Button onClick={() => setOpen(true)}>{t("app.requestAdjustmentLabel")}</Button>
        </div>
      )}

      <Card>
        <CardContent className="pt-6">
          {adjustments.length === 0 ? (
            <EmptyState title={t("app.noAdjustmentRequestsYet")} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("formLabels.date")}</TableHead>
                  <TableHead>{t("app.itemTypeLabel")}</TableHead>
                  <TableHead>{t("app.countedQuantityLabel")}</TableHead>
                  <TableHead>{t("formLabels.reason")}</TableHead>
                  <TableHead>{t("statusLabels.status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {adjustments.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>{formatDate(a.requested_at, locale)}</TableCell>
                    <TableCell>
                      {a.item_type === "raw_material"
                        ? rmById.get(a.raw_material_id ?? "")?.name ?? t("app.unknownRawMaterial")
                        : productById.get(a.product_id ?? "")?.name}
                    </TableCell>
                    <TableCell>
                      <QuantityWithUnit
                        baseQuantity={a.counted_quantity}
                        baseUnit={baseUnitForItemType(a.item_type)}
                        enteredQuantity={a.entered_quantity}
                        enteredUnit={a.entered_unit}
                        bagWeightKg={
                          a.item_type === "raw_material"
                            ? rmById.get(a.raw_material_id ?? "")?.bag_weight_kg ?? 100
                            : productById.get(a.product_id ?? "")?.pack_kg ?? 50
                        }
                      />
                    </TableCell>
                    <TableCell>{a.reason}</TableCell>
                    <TableCell>
                      <Badge status={STATUS_BADGE[a.status]}>{t(`statusLabels.${a.status}`)}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {canRequest && (
        <RequestAdjustmentDialog role={role} rawMaterials={rawMaterials} products={products} open={open} onOpenChange={setOpen} />
      )}
    </div>
  );
}
