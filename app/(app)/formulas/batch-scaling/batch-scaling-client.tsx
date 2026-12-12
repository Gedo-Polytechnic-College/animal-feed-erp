"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { expectedKg } from "@/lib/production/calc";
import type { Product, Formula, FormulaVersion, FormulaLine, RawMaterial } from "@/lib/supabase/types";

export function BatchScalingClient({
  products,
  formulas,
  versions,
  lines,
  rawMaterials,
}: {
  products: Product[];
  formulas: Formula[];
  versions: FormulaVersion[];
  lines: FormulaLine[];
  rawMaterials: RawMaterial[];
}) {
  const t = useTranslations();
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [bagsPlanned, setBagsPlanned] = useState("10");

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

  const bags = Number(bagsPlanned) || 0;
  const bagWeightKg = products.find((p) => p.id === productId)?.pack_kg ?? 50;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="scaling-product">{t("formLabels.product")}</Label>
            <select
              id="scaling-product"
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="scaling-bags">{t("app.bagsPlannedLabel")}</Label>
            <Input id="scaling-bags" type="number" min="0" step="1" value={bagsPlanned} onChange={(e) => setBagsPlanned(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      {!version ? (
        <p className="text-sm text-foreground/60">{t("app.noFormulaYet")}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.rawMaterial")}</TableHead>
              <TableHead>{t("app.inclusionPercentLabel")}</TableHead>
              <TableHead>{t("app.expectedKgLabel")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {versionLines.map((line) => (
              <TableRow key={line.id}>
                <TableCell>{rmById.get(line.raw_material_id)?.name ?? "—"}</TableCell>
                <TableCell>{Number(line.inclusion_percent).toFixed(3)}%</TableCell>
                <TableCell>{expectedKg(bags, Number(line.inclusion_percent), bagWeightKg).toLocaleString()} kg</TableCell>
              </TableRow>
            ))}
            <TableRow>
              <TableCell className="font-semibold">{t("formLabels.total")}</TableCell>
              <TableCell />
              <TableCell className="font-semibold">{(bags * bagWeightKg).toLocaleString()} kg</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      )}
    </div>
  );
}
