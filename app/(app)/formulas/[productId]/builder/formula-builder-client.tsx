"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { OverrideReasonField } from "@/components/shared/override-reason-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmationDialog } from "@/components/states/confirmation-dialog";
import { useToast } from "@/hooks/use-toast";
import { saveFormulaDraft, approveFormulaVersion } from "@/lib/formulas/actions";
import { sumInclusionPercent, isFormulaTotalValid } from "@/lib/formulas/calc";
import { computeWeightedNutrientTotals, nutrientTargetStatus } from "@/lib/formulas/nutrition-calc";
import type {
  FormulaLine,
  RawMaterial,
  UserRole,
  NutrientDefinition,
  IngredientNutrient,
  ProductNutrientTarget,
} from "@/lib/supabase/types";

type Row = { raw_material_id: string; inclusion_percent: string };

export function FormulaBuilderClient({
  productId,
  productName,
  rawMaterials,
  formulaVersionId,
  initialLines,
  role,
  nutrientDefinitions,
  ingredientNutrients,
  nutrientTargets,
}: {
  productId: string;
  productName: string;
  rawMaterials: RawMaterial[];
  formulaVersionId: string | null;
  initialLines: FormulaLine[];
  role: UserRole | null;
  nutrientDefinitions: NutrientDefinition[];
  ingredientNutrients: IngredientNutrient[];
  nutrientTargets: ProductNutrientTarget[];
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [versionId, setVersionId] = useState(formulaVersionId);
  const [rows, setRows] = useState<Row[]>(
    initialLines.length > 0
      ? initialLines.map((l) => ({ raw_material_id: l.raw_material_id, inclusion_percent: String(l.inclusion_percent) }))
      : [{ raw_material_id: rawMaterials[0]?.id ?? "", inclusion_percent: "" }],
  );
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");

  const parsedLines = useMemo(
    () => rows.map((r) => ({ inclusion_percent: Number(r.inclusion_percent) || 0 })),
    [rows],
  );
  const total = sumInclusionPercent(parsedLines);
  const isValidTotal = isFormulaTotalValid(parsedLines);

  const targetByCode = useMemo(() => new Map(nutrientTargets.map((x) => [x.nutrient_code, x])), [nutrientTargets]);
  const weightedTotals = useMemo(
    () =>
      computeWeightedNutrientTotals(
        rows.filter((r) => r.raw_material_id && r.inclusion_percent).map((r) => ({
          raw_material_id: r.raw_material_id,
          inclusion_percent: Number(r.inclusion_percent) || 0,
        })),
        nutrientDefinitions.map((d) => d.code),
        ingredientNutrients,
      ),
    [rows, nutrientDefinitions, ingredientNutrients],
  );

  function updateRow(i: number, patch: Partial<Row>) {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  }

  function addRow() {
    const used = new Set(rows.map((r) => r.raw_material_id));
    const next = rawMaterials.find((m) => !used.has(m.id));
    setRows((prev) => [...prev, { raw_material_id: next?.id ?? "", inclusion_percent: "" }]);
  }

  function removeRow(i: number) {
    setRows((prev) => prev.filter((_, idx) => idx !== i));
  }

  async function doSave(): Promise<string | null> {
    const lines = rows
      .filter((r) => r.raw_material_id && r.inclusion_percent)
      .map((r) => ({ raw_material_id: r.raw_material_id, inclusion_percent: Number(r.inclusion_percent) }));
    const result = await saveFormulaDraft({
      product_id: productId,
      formula_version_id: versionId,
      lines,
    });
    if ("error" in result) {
      setError(result.error);
      return null;
    }
    setVersionId(result.formulaVersionId);
    return result.formulaVersionId;
  }

  function handleSaveDraft() {
    setError(null);
    startTransition(async () => {
      const id = await doSave();
      if (!id) return;
      toast({ title: t("buttonsAndActions.saveDraft") });
      router.push(`/formulas/${productId}`);
    });
  }

  function handleApproveClick() {
    setError(null);
    setConfirmOpen(true);
  }

  function handleConfirmApprove() {
    startTransition(async () => {
      const id = await doSave();
      if (!id) {
        setConfirmOpen(false);
        return;
      }
      const result = await approveFormulaVersion(id, role === "main_admin" ? overrideReason : undefined);
      if ("error" in result) {
        setError(result.error);
        setConfirmOpen(false);
        return;
      }
      setConfirmOpen(false);
      toast({ title: t("menuFormulaManager.formulaApproval") });
      router.push(`/formulas/${productId}`);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">
        {t("menuFormulaManager.formulaBuilder")} — {productName}
      </h1>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("menuFormulaManager.addRemoveIngredient")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("formLabels.rawMaterial")}</TableHead>
                <TableHead>{t("app.inclusionPercentLabel")}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, i) => (
                <TableRow key={i}>
                  <TableCell>
                    <select
                      value={row.raw_material_id}
                      onChange={(e) => updateRow(i, { raw_material_id: e.target.value })}
                      className="h-10 w-full rounded-md border border-border bg-surface px-3 text-sm"
                    >
                      <option value="">—</option>
                      {rawMaterials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      min="0"
                      step="0.001"
                      value={row.inclusion_percent}
                      onChange={(e) => updateRow(i, { inclusion_percent: e.target.value })}
                      className="max-w-[140px]"
                    />
                  </TableCell>
                  <TableCell>
                    <Button variant="outline" size="sm" onClick={() => removeRow(i)} disabled={rows.length <= 1}>
                      {t("buttonsAndActions.remove")}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Button variant="outline" onClick={addRow} className="w-fit">
            {t("menuFormulaManager.addIngredient")}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("menuFormulaManager.formulaValidation")}</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center gap-3">
          <Badge status={isValidTotal ? "approved" : "error"}>
            {t("formLabels.total")}: {total.toFixed(3)}%
          </Badge>
          {!isValidTotal && <p className="text-sm text-status-error">{t("app.formulaTotalMustBe100")}</p>}
        </CardContent>
      </Card>

      {nutrientDefinitions.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t("app.nutrientTargetsTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <p className="text-xs text-foreground/60">{t("app.nutrientAdvisoryNote")}</p>
            {nutrientDefinitions.map((d) => {
              const totalValue = weightedTotals[d.code] ?? null;
              const target = targetByCode.get(d.code);
              const status = nutrientTargetStatus(totalValue, target?.min_value ?? null, target?.max_value ?? null);
              return (
                <div key={d.code} className="flex items-center justify-between gap-2 text-sm">
                  <span>
                    {d.label_en} ({d.unit})
                  </span>
                  <div className="flex items-center gap-2">
                    <span>{totalValue === null ? "—" : totalValue.toFixed(3)}</span>
                    {status === "below_min" && <Badge status="error">{t("app.nutrientBelowMinLabel")}</Badge>}
                    {status === "above_max" && <Badge status="error">{t("app.nutrientAboveMaxLabel")}</Badge>}
                    {status === "ok" && <Badge status="approved">{t("app.varianceStatus.ok")}</Badge>}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {role === "main_admin" && (
        <Card>
          <CardContent className="flex flex-col gap-1.5 pt-6">
            <OverrideReasonField
              value={overrideReason}
              onChange={setOverrideReason}
              note={t("app.adminOverrideApprovalNote")}
            />
          </CardContent>
        </Card>
      )}

      {error && <p className="text-sm text-status-error">{error}</p>}

      <div className="flex gap-2">
        <Button variant="outline" onClick={handleSaveDraft} disabled={isPending}>
          {t("buttonsAndActions.saveDraft")}
        </Button>
        <Button onClick={handleApproveClick} disabled={isPending || !isValidTotal}>
          {t("menuFormulaManager.formulaApproval")}
        </Button>
      </div>

      <ConfirmationDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("menuFormulaManager.formulaApproval")}
        description={t("app.formulaApprovalConfirmBody")}
        confirmLabel={t("menuFormulaManager.formulaApproval")}
        cancelLabel={t("buttonsAndActions.cancel")}
        onConfirm={handleConfirmApprove}
        confirming={isPending}
      />
    </div>
  );
}
