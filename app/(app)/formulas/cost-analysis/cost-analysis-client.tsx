"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Product, Formula, FormulaVersion, CostSnapshot, RawMaterialWac, RawMaterial } from "@/lib/supabase/types";

function PriceCell({ value }: { value: number | null }) {
  const t = useTranslations();
  if (value === null) return <Badge status="pending">{t("app.pendingNoPurchasesYet")}</Badge>;
  return <span>{value.toLocaleString()}</span>;
}

export function CostAnalysisClient({
  products,
  formulas,
  versions,
  snapshots,
  rawMaterials,
  currentWac,
}: {
  products: Product[];
  formulas: Formula[];
  versions: FormulaVersion[];
  snapshots: CostSnapshot[];
  rawMaterials: RawMaterial[];
  currentWac: RawMaterialWac[];
}) {
  const t = useTranslations();
  const productsWithFormula = useMemo(
    () => products.filter((p) => formulas.some((f) => f.product_id === p.id && versions.some((v) => v.formula_id === f.id))),
    [products, formulas, versions],
  );
  const [productId, setProductId] = useState(productsWithFormula[0]?.id ?? "");

  const rmById = useMemo(() => new Map(rawMaterials.map((m) => [m.id, m])), [rawMaterials]);
  const wacById = useMemo(() => new Map(currentWac.map((w) => [w.raw_material_id, w])), [currentWac]);

  const version = useMemo(() => {
    const formula = formulas.find((f) => f.product_id === productId);
    if (!formula) return null;
    return versions.find((v) => v.formula_id === formula.id) ?? null;
  }, [formulas, versions, productId]);

  const rows = useMemo(() => (version ? snapshots.filter((s) => s.formula_version_id === version.id) : []), [snapshots, version]);

  if (productsWithFormula.length === 0) {
    return <p className="text-sm text-foreground/60">{t("app.noFormulaYet")}</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardContent className="flex flex-wrap gap-2 pt-6">
          {productsWithFormula.map((p) => (
            <button
              key={p.id}
              onClick={() => setProductId(p.id)}
              className={`rounded-md border px-3 py-1.5 text-sm ${
                p.id === productId ? "border-primary bg-primary/10 font-medium" : "border-border"
              }`}
            >
              {p.name}
            </button>
          ))}
        </CardContent>
      </Card>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("formLabels.rawMaterial")}</TableHead>
            <TableHead>{t("app.inclusionPercentLabel")}</TableHead>
            <TableHead>{t("app.wacAtApprovalLabel")}</TableHead>
            <TableHead>{t("app.latestPriceAtApprovalLabel")}</TableHead>
            <TableHead>{t("app.currentWacLabel")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((s) => (
            <TableRow key={s.id}>
              <TableCell>{rmById.get(s.raw_material_id)?.name ?? "—"}</TableCell>
              <TableCell>{Number(s.inclusion_percent).toFixed(3)}%</TableCell>
              <TableCell>
                <PriceCell value={s.wac_per_kg} />
              </TableCell>
              <TableCell>
                <PriceCell value={s.latest_price_per_kg} />
              </TableCell>
              <TableCell>
                <PriceCell value={wacById.get(s.raw_material_id)?.wac_per_kg ?? null} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
