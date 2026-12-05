"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/lib/i18n/format-date";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmationDialog } from "@/components/states/confirmation-dialog";
import { useToast } from "@/hooks/use-toast";
import { decideBatchVariance } from "@/lib/production/actions";
import type { Batch, BatchLine, BatchWorker, RawMaterial, ProductionWorkerName } from "@/lib/supabase/types";

const STATUS_BADGE = {
  ok: "approved",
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
  canDecide,
}: {
  batch: Batch;
  lines: BatchLine[];
  batchWorkers: BatchWorker[];
  rawMaterials: RawMaterial[];
  workers: ProductionWorkerName[];
  canDecide: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [comment, setComment] = useState("");
  const [confirmAction, setConfirmAction] = useState<"approve" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const rmById = useMemo(() => new Map(rawMaterials.map((m) => [m.id, m])), [rawMaterials]);
  const workerById = useMemo(() => new Map(workers.map((w) => [w.id, w])), [workers]);

  function handleDecide(approved: boolean) {
    setError(null);
    startTransition(async () => {
      const result = await decideBatchVariance(batch.id, approved, comment);
      if ("error" in result) {
        setError(result.error);
        setConfirmAction(null);
        return;
      }
      setConfirmAction(null);
      toast({ title: t("app.varianceDecisionRecorded") });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-sm">{t("formLabels.date")}: {formatDate(batch.batch_date, locale)}</CardTitle>
          <Badge status={STATUS_BADGE[batch.variance_status]}>{t(`app.varianceStatus.${batch.variance_status}`)}</Badge>
        </CardHeader>
        <CardContent className="grid gap-2 text-sm sm:grid-cols-3">
          <p>{t("app.bagsPlannedLabel")}: {batch.bags_planned}</p>
          <p>{t("app.bagsExpectedLabel")}: {batch.bags_expected}</p>
          <p>{t("dashboardAndReports.bagsProduced")}: {batch.bags_produced}</p>
          {batch.bags_shortfall_reason && <p className="sm:col-span-3">{t("app.bagsShortfallReasonLabel")}: {batch.bags_shortfall_reason}</p>}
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

      {batch.variance_status === "variance_pending" && canDecide && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t("app.varianceDecisionTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="variance-comment">{t("app.varianceCommentLabel")} <span aria-hidden>*</span></Label>
              <Input id="variance-comment" value={comment} onChange={(e) => setComment(e.target.value)} />
            </div>
            {error && <p className="text-sm text-status-error">{error}</p>}
            <div className="flex gap-2">
              <Button onClick={() => setConfirmAction("approve")} disabled={isPending || !comment.trim()}>
                {t("buttonsAndActions.approve")}
              </Button>
              <Button variant="outline" onClick={() => setConfirmAction("reject")} disabled={isPending || !comment.trim()}>
                {t("buttonsAndActions.reject")}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {(batch.variance_status === "variance_approved" || batch.variance_status === "variance_rejected") && batch.variance_comment && (
        <Card>
          <CardContent className="pt-6 text-sm text-foreground/60">
            {t("app.varianceCommentLabel")}: {batch.variance_comment}
          </CardContent>
        </Card>
      )}

      <ConfirmationDialog
        open={confirmAction !== null}
        onOpenChange={(open) => !open && setConfirmAction(null)}
        title={confirmAction === "approve" ? t("buttonsAndActions.approve") : t("buttonsAndActions.reject")}
        description={t("app.varianceDecisionConfirmBody")}
        confirmLabel={confirmAction === "approve" ? t("buttonsAndActions.approve") : t("buttonsAndActions.reject")}
        cancelLabel={t("buttonsAndActions.cancel")}
        onConfirm={() => handleDecide(confirmAction === "approve")}
        confirming={isPending}
      />
    </div>
  );
}
