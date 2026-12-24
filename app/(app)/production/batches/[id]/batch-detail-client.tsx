"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { EthiopianDateDisplay } from "@/components/shared/ethiopian-date-display";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FgQuantityDisplayClient } from "@/components/shared/fg-quantity-display-client";
import type { Batch, BatchLine, BatchWorker, RawMaterial, ProductionWorkerName } from "@/lib/supabase/types";

const STATUS_BADGE = {
  ok: "approved",
  over_limit: "pending",
  variance_pending: "pending",
  variance_approved: "approved",
  variance_rejected: "error",
} as const;

export function BatchDetailClient({
  batch,
  lines,
  batchWorkers,
  rawMaterials,
  workers,
  packKg,
}: {
  batch: Batch;
  lines: BatchLine[];
  batchWorkers: BatchWorker[];
  rawMaterials: RawMaterial[];
  workers: ProductionWorkerName[];
  packKg: number;
}) {
  const t = useTranslations();
  const locale = useLocale();

  const rmById = useMemo(() => new Map(rawMaterials.map((m) => [m.id, m])), [rawMaterials]);
  const workerById = useMemo(() => new Map(workers.map((w) => [w.id, w])), [workers]);

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-sm">{t("formLabels.date")}: <EthiopianDateDisplay value={batch.batch_date} language={locale} /></CardTitle>
          <Badge status={STATUS_BADGE[batch.variance_status]}>{t(`app.varianceStatus.${batch.variance_status}`)}</Badge>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm sm:grid-cols-3">
          <p>{t("app.bagsPlannedLabel")}: <FgQuantityDisplayClient bags={Number(batch.bags_planned)} packKg={packKg} /></p>
          <p>{t("app.bagsExpectedLabel")}: <FgQuantityDisplayClient bags={Number(batch.bags_expected)} packKg={packKg} /></p>
          <p>{t("dashboardAndReports.bagsProduced")}: <FgQuantityDisplayClient bags={Number(batch.bags_produced)} packKg={packKg} /></p>
          {batch.bags_shortfall_reason && <p className="sm:col-span-3">{t("app.bagsShortfallReasonLabel")}: {batch.bags_shortfall_reason}</p>}
          <p>{t("app.leftoverKgLabel")}: {Number(batch.leftover_kg).toLocaleString()} kg</p>
          <p>{t("app.outputKgLabel")}: {batch.output_kg === null ? "—" : Number(batch.output_kg).toLocaleString()} kg</p>
          <p className="flex items-center gap-2">
            {t("app.outputLossLabel")}:{" "}
            {batch.loss_kg === null
              ? "—"
              : `${Number(batch.loss_kg).toLocaleString()} kg (${Number(batch.loss_percent).toFixed(1)}%, ${Number(batch.loss_value_etb ?? 0).toLocaleString()} ETB)`}
            {batch.loss_over_limit && <Badge status="error">{t("app.lossOverLimitLabel")}</Badge>}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("app.ingredientsUsedLabel")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("formLabels.rawMaterial")}</TableHead>
                <TableHead>{t("app.expectedKgLabel")}</TableHead>
                <TableHead>{t("app.actualKgLabel")}</TableHead>
                <TableHead>{t("app.varianceLabel")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((l) => (
                <TableRow key={l.id}>
                  <TableCell>{rmById.get(l.raw_material_id)?.name ?? "—"}</TableCell>
                  <TableCell>{Number(l.expected_kg).toLocaleString()} kg</TableCell>
                  <TableCell>{Number(l.actual_kg).toLocaleString()} kg</TableCell>
                  <TableCell>
                    <Badge status={l.out_of_variance ? "error" : "approved"}>{Number(l.variance_percent).toFixed(1)}%</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("app.workersOnThisBatchLabel")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {batchWorkers.map((bw) => (
            <Badge key={bw.id} status="neutral">
              {workerById.get(bw.worker_id)?.full_name ?? "—"}
            </Badge>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("formLabels.machinesUsed")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-1 text-sm">
          <p>{t("app.kanDaakuLabel")}: {batch.kan_daaku_used ? t("app.yesLabel") : t("app.noLabel")}</p>
          <p>{t("app.kanWaliitiMakuLabel")}: {batch.kan_waliiti_maku_used ? t("app.yesLabel") : t("app.noLabel")}</p>
          {batch.machine_note && <p>{t("formLabels.notes")}: {batch.machine_note}</p>}
        </CardContent>
      </Card>

      {(batch.variance_status === "variance_approved" || batch.variance_status === "variance_rejected") && batch.variance_comment && (
        <Card>
          <CardContent className="pt-6 text-sm text-foreground/60">
            {t("app.varianceCommentLabel")}: {batch.variance_comment}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
