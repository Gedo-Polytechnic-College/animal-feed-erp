"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { checkTransactionDate } from "@/lib/shared/transaction-date";
import { getAddisTodayIsoDate } from "@/lib/i18n/format-date";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FgQuantityBagsInput } from "@/components/shared/fg-quantity-bags-input";
import { EthiopianDatePicker } from "@/components/shared/ethiopian-date-picker";
import { useToast } from "@/hooks/use-toast";
import { saveBatch } from "@/lib/production/actions";
import {
  expectedKg,
  variancePercent,
  isOutOfVariance,
  bagsExpectedFromActualKg,
  outputKg,
  lossKg,
  lossPercent,
  isOverNormalLoss,
} from "@/lib/production/calc";
import type { Product, Formula, FormulaVersion, FormulaLine, RawMaterial, ProductionWorkerName } from "@/lib/supabase/types";

export function NewBatchClient({
  products,
  formulas,
  versions,
  lines,
  rawMaterials,
  todaysWorkers,
  varianceLimitPercent,
  normalLossLimitPercent,
  maxBackdateDays,
}: {
  products: Product[];
  formulas: Formula[];
  versions: FormulaVersion[];
  lines: FormulaLine[];
  rawMaterials: RawMaterial[];
  todaysWorkers: ProductionWorkerName[];
  varianceLimitPercent: number;
  normalLossLimitPercent: number;
  maxBackdateDays: number;
}) {
  const t = useTranslations();
  const language = useLocale();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const productsWithFormula = useMemo(
    () => products.filter((p) => formulas.some((f) => f.product_id === p.id && versions.some((v) => v.formula_id === f.id))),
    [products, formulas, versions],
  );

  const [productId, setProductId] = useState(productsWithFormula[0]?.id ?? "");
  const [batchDate, setBatchDate] = useState(getAddisTodayIsoDate());
  const [backdateReason, setBackdateReason] = useState("");
  const [bagsPlanned, setBagsPlanned] = useState("10");
  const [actualKg, setActualKg] = useState<Record<string, string>>({});
  const [bagsProduced, setBagsProduced] = useState<number | null>(null);
  const [leftoverKg, setLeftoverKg] = useState("");
  const [shortfallReason, setShortfallReason] = useState("");
  const [kanDaaku, setKanDaaku] = useState(false);
  const [kanWaliitiMaku, setKanWaliitiMaku] = useState(false);
  const [machineNote, setMachineNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const rmById = useMemo(() => new Map(rawMaterials.map((m) => [m.id, m])), [rawMaterials]);

  const version = useMemo(() => {
    const formula = formulas.find((f) => f.product_id === productId);
    if (!formula) return null;
    return versions.find((v) => v.formula_id === formula.id) ?? null;
  }, [formulas, versions, productId]);

  const versionLines = useMemo(
    () => (version ? lines.filter((l) => l.formula_version_id === version.id) : []),
    [lines, version],
  );

  const bagWeightKg = productsWithFormula.find((p) => p.id === productId)?.pack_kg ?? 50;
  const bags = Number(bagsPlanned) || 0;
  const rows = versionLines.map((line) => {
    const expected = expectedKg(bags, Number(line.inclusion_percent), bagWeightKg);
    const actual = Number(actualKg[line.raw_material_id]) || 0;
    const pct = variancePercent(actual, expected);
    const outOfVariance = isOutOfVariance(actual, expected, varianceLimitPercent);
    return { line, expected, actual, pct, outOfVariance };
  });
  const totalActualKg = rows.reduce((sum, r) => sum + r.actual, 0);
  const bagsExpected = bagsExpectedFromActualKg(totalActualKg, bagWeightKg);
  const anyOutOfVariance = rows.some((r) => r.outOfVariance);
  const producedNum = bagsProduced ?? 0;
  const leftoverNum = Number(leftoverKg) || 0;
  const needsShortfallReason = bagsProduced !== null && producedNum < bagsExpected;

  const liveOutputKg = outputKg(producedNum, bagWeightKg, leftoverNum);
  const liveLossKg = lossKg(totalActualKg, liveOutputKg);
  const liveLossPercent = lossPercent(liveLossKg, totalActualKg);
  const liveOverNormalLoss = bagsProduced !== null && isOverNormalLoss(liveLossPercent, normalLossLimitPercent);
  const dateOk = checkTransactionDate(new Date(batchDate), backdateReason, { maxBackdateDays }).ok;

  function handleSave() {
    setError(null);
    startTransition(async () => {
      const result = await saveBatch({
        product_id: productId,
        batch_date: batchDate,
        bags_planned: bags,
        lines: versionLines.map((l) => ({ raw_material_id: l.raw_material_id, actual_kg: Number(actualKg[l.raw_material_id]) || 0 })),
        bags_produced: producedNum,
        leftover_kg: leftoverNum,
        kan_daaku_used: kanDaaku,
        kan_waliiti_maku_used: kanWaliitiMaku,
        machine_note: machineNote || undefined,
        bags_shortfall_reason: shortfallReason || undefined,
        backdate_reason: backdateReason || undefined,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("menuProduction.newProductionBatch") });
      router.push(`/production/batches/${result.id}`);
    });
  }

  if (productsWithFormula.length === 0) {
    return <p className="text-sm text-foreground/60">{t("app.noFormulaYet")}</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="batch-product">{t("formLabels.product")}</Label>
            <select
              id="batch-product"
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              {productsWithFormula.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="batch-date">{t("formLabels.date")}</Label>
            <EthiopianDatePicker
              id="batch-date"
              value={batchDate}
              onChange={setBatchDate}
              language={language}
              mode="backdate"
              maxBackdateDays={maxBackdateDays}
              reason={backdateReason}
              onReasonChange={setBackdateReason}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="batch-bags-planned">{t("app.bagsPlannedLabel")}</Label>
            <Input id="batch-bags-planned" type="number" min="0" step="1" value={bagsPlanned} onChange={(e) => setBagsPlanned(e.target.value)} />
          </div>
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
              {rows.map(({ line, expected, pct, outOfVariance }) => (
                <TableRow key={line.id}>
                  <TableCell>{rmById.get(line.raw_material_id)?.name ?? "—"}</TableCell>
                  <TableCell>{expected.toLocaleString()} kg</TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      min="0"
                      step="0.001"
                      value={actualKg[line.raw_material_id] ?? ""}
                      onChange={(e) => setActualKg((prev) => ({ ...prev, [line.raw_material_id]: e.target.value }))}
                      className="max-w-[140px]"
                    />
                  </TableCell>
                  <TableCell>
                    <Badge status={outOfVariance ? "error" : "approved"}>{pct.toFixed(1)}%</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {anyOutOfVariance && <p className="mt-2 text-sm text-status-error">{t("app.varianceOverLimitNote", { n: varianceLimitPercent })}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <FgQuantityBagsInput
              idPrefix="batch-bags-produced"
              quantityId="batch-bags-produced"
              label={t("dashboardAndReports.bagsProduced")}
              packKg={bagWeightKg}
              onBagsChange={setBagsProduced}
            />
            <p className="text-xs text-foreground/60">{t("app.bagsExpectedLabel")}: {bagsExpected}</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="batch-leftover-kg">{t("app.leftoverKgLabel")}</Label>
            <Input id="batch-leftover-kg" type="number" min="0" step="0.001" value={leftoverKg} onChange={(e) => setLeftoverKg(e.target.value)} />
          </div>
          {needsShortfallReason && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="batch-shortfall-reason">{t("app.bagsShortfallReasonLabel")} <span aria-hidden>*</span></Label>
              <Input id="batch-shortfall-reason" value={shortfallReason} onChange={(e) => setShortfallReason(e.target.value)} />
            </div>
          )}
          {bagsProduced !== null && (
            <div className="flex flex-col gap-1 sm:col-span-2">
              <p className="text-sm text-foreground/80">
                {t("app.outputLossLabel")}: {liveLossKg.toFixed(1)} kg ({liveLossPercent.toFixed(1)}%)
              </p>
              {liveOverNormalLoss && (
                <p className="text-sm text-status-error">{t("app.lossOverLimitNote", { n: normalLossLimitPercent })}</p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("app.workersOnThisBatchLabel")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {todaysWorkers.length === 0 ? (
            <p className="text-sm text-status-error">
              {t("app.noAttendanceRecordedTodayNote")}{" "}
              <Link href="/production/attendance" className="underline underline-offset-4">
                {t("menuProduction.todaysWorkers")}
              </Link>
            </p>
          ) : (
            <p className="flex flex-wrap gap-2 text-sm text-foreground/80">
              {todaysWorkers.map((w) => (
                <Badge key={w.id} status="neutral">{w.full_name}</Badge>
              ))}
            </p>
          )}
          <p className="text-xs text-foreground/60">{t("app.workersFromAttendanceNote")}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("formLabels.machinesUsed")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={kanDaaku} onChange={(e) => setKanDaaku(e.target.checked)} />
            {t("app.kanDaakuLabel")}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={kanWaliitiMaku} onChange={(e) => setKanWaliitiMaku(e.target.checked)} />
            {t("app.kanWaliitiMakuLabel")}
          </label>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="batch-machine-note">{t("formLabels.notes")}</Label>
            <Input id="batch-machine-note" value={machineNote} onChange={(e) => setMachineNote(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      {error && <p className="text-sm text-status-error">{error}</p>}

      <Button
        onClick={handleSave}
        disabled={
          isPending ||
          !productId ||
          todaysWorkers.length === 0 ||
          bagsProduced === null ||
          (needsShortfallReason && !shortfallReason) ||
          !dateOk
        }
        className="w-fit"
      >
        {t("buttonsAndActions.save")}
      </Button>
    </div>
  );
}
