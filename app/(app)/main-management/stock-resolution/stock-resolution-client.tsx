"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/lib/i18n/format-date";
import { EthiopianDateDisplay } from "@/components/shared/ethiopian-date-display";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/states/empty-state";
import { QuantityWithUnit } from "@/components/shared/quantity-with-unit";
import { baseUnitForItemType } from "@/lib/units/quantity";
import { TransferDetailClient } from "../../transfers/[id]/transfer-detail-client";
import { DecideAdjustmentDialog } from "../../stock-adjustments/decide-adjustment-dialog";
import { DecideWastageDialog } from "../../wastage/decide-wastage-dialog";
import type { Transfer, TransferCase, StockAdjustment, WastageRecord, Product, RawMaterial } from "@/lib/supabase/types";

/** MM-29: open transfer cases, pending stock adjustments, and pending
 * wastage requests (Phase 7A item 4), all decided only by User 5. */
export function StockResolutionClient({
  openCases,
  transfersById,
  pendingAdjustments,
  pendingWastage,
  rawMaterials,
  products,
  viewerId,
}: {
  openCases: TransferCase[];
  transfersById: Map<string, Transfer>;
  pendingAdjustments: StockAdjustment[];
  pendingWastage: WastageRecord[];
  rawMaterials: RawMaterial[];
  products: Product[];
  viewerId: string | null;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [decision, setDecision] = useState<{ adjustment: StockAdjustment; approved: boolean } | null>(null);
  const [wastageDecision, setWastageDecision] = useState<{ record: WastageRecord; approved: boolean } | null>(null);
  const rmById = new Map(rawMaterials.map((m) => [m.id, m]));
  const productById = new Map(products.map((p) => [p.id, p]));
  const bagWeightFor = (itemType: "raw_material" | "finished_goods", rawMaterialId: string | null, productId: string | null) =>
    itemType === "raw_material"
      ? rmById.get(rawMaterialId ?? "")?.bag_weight_kg ?? 100
      : productById.get(productId ?? "")?.pack_kg ?? 50;

  return (
    <Tabs defaultValue="transfers">
      <TabsList>
        <TabsTrigger value="transfers">{t("app.transferCasesTabLabel")} ({openCases.length})</TabsTrigger>
        <TabsTrigger value="adjustments">{t("app.adjustmentRequestsTabLabel")} ({pendingAdjustments.length})</TabsTrigger>
        <TabsTrigger value="wastage">{t("app.wastageRequestsTabLabel")} ({pendingWastage.length})</TabsTrigger>
      </TabsList>

      <TabsContent value="transfers">
        {openCases.length === 0 ? (
          <EmptyState title={t("app.noOpenTransferCases")} />
        ) : (
          <div className="flex flex-col gap-4">
            {openCases.map((c) => {
              const tr = transfersById.get(c.transfer_id);
              return (
                <div key={c.id} className="flex flex-col gap-2">
                  <p className="text-sm text-foreground/60">
                    {tr ? <EthiopianDateDisplay value={tr.dispatch_at} language={locale} /> : ""}
                  </p>
                  <TransferDetailClient transferCase={c} canAddFindings canDecide />
                </div>
              );
            })}
          </div>
        )}
      </TabsContent>

      <TabsContent value="adjustments">
        {pendingAdjustments.length === 0 ? (
          <EmptyState title={t("app.noPendingAdjustmentRequests")} />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">{t("app.adjustmentRequestsTabLabel")}</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("formLabels.date")}</TableHead>
                    <TableHead>{t("app.itemTypeLabel")}</TableHead>
                    <TableHead>{t("app.systemQuantityLabel")}</TableHead>
                    <TableHead>{t("app.countedQuantityLabel")}</TableHead>
                    <TableHead>{t("formLabels.reason")}</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pendingAdjustments.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell>{formatDate(a.requested_at, locale)}</TableCell>
                      <TableCell>
                        {a.item_type === "raw_material" ? rmById.get(a.raw_material_id ?? "")?.name : productById.get(a.product_id ?? "")?.name}
                        {a.location && <Badge status="neutral" className="ml-1">{t(`app.location.${a.location}`)}</Badge>}
                      </TableCell>
                      <TableCell>
                        <QuantityWithUnit
                          baseQuantity={a.system_quantity_at_request}
                          baseUnit={baseUnitForItemType(a.item_type)}
                          enteredQuantity={null}
                          enteredUnit={null}
                          bagWeightKg={bagWeightFor(a.item_type, a.raw_material_id, a.product_id)}
                        />
                      </TableCell>
                      <TableCell>
                        <QuantityWithUnit
                          baseQuantity={a.counted_quantity}
                          baseUnit={baseUnitForItemType(a.item_type)}
                          enteredQuantity={a.entered_quantity}
                          enteredUnit={a.entered_unit}
                          bagWeightKg={bagWeightFor(a.item_type, a.raw_material_id, a.product_id)}
                        />
                      </TableCell>
                      <TableCell>{a.reason}</TableCell>
                      <TableCell>
                        <div className="flex gap-2">
                          <Button size="sm" onClick={() => setDecision({ adjustment: a, approved: true })}>
                            {t("buttonsAndActions.approve")}
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setDecision({ adjustment: a, approved: false })}>
                            {t("buttonsAndActions.reject")}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
      </TabsContent>

      <TabsContent value="wastage">
        {pendingWastage.length === 0 ? (
          <EmptyState title={t("app.noPendingWastageRequests")} />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">{t("app.wastageRequestsTabLabel")}</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("formLabels.date")}</TableHead>
                    <TableHead>{t("app.itemTypeLabel")}</TableHead>
                    <TableHead>{t("app.quantityLabel")}</TableHead>
                    <TableHead>{t("formLabels.reason")}</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pendingWastage.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell><EthiopianDateDisplay value={r.wastage_date} language={locale} /></TableCell>
                      <TableCell>
                        {r.item_type === "raw_material" ? rmById.get(r.raw_material_id ?? "")?.name : productById.get(r.product_id ?? "")?.name}
                        {r.location && <Badge status="neutral" className="ml-1">{t(`app.location.${r.location}`)}</Badge>}
                      </TableCell>
                      <TableCell>
                        <QuantityWithUnit
                          baseQuantity={r.quantity}
                          baseUnit={baseUnitForItemType(r.item_type)}
                          enteredQuantity={r.entered_quantity}
                          enteredUnit={r.entered_unit}
                          bagWeightKg={bagWeightFor(r.item_type, r.raw_material_id, r.product_id)}
                        />
                      </TableCell>
                      <TableCell>
                        {t(`app.wastageReason.${r.reason}`)}
                        {r.note && <span className="ml-1 text-foreground/60">({r.note})</span>}
                      </TableCell>
                      <TableCell>
                        <div className="flex gap-2">
                          <Button size="sm" onClick={() => setWastageDecision({ record: r, approved: true })}>
                            {t("buttonsAndActions.approve")}
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setWastageDecision({ record: r, approved: false })}>
                            {t("buttonsAndActions.reject")}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
      </TabsContent>

      <DecideAdjustmentDialog
        adjustment={decision?.adjustment ?? null}
        approved={decision?.approved ?? true}
        isOwnRequest={decision?.adjustment.requested_by === viewerId}
        open={decision !== null}
        onOpenChange={(open) => !open && setDecision(null)}
      />
      <DecideWastageDialog
        record={wastageDecision?.record ?? null}
        approved={wastageDecision?.approved ?? true}
        isOwnRequest={wastageDecision?.record.requested_by === viewerId}
        open={wastageDecision !== null}
        onOpenChange={(open) => !open && setWastageDecision(null)}
      />
    </Tabs>
  );
}
