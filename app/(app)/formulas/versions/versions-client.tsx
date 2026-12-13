"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/lib/i18n/format-date";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Product, Formula, FormulaVersion, FormulaLine, RawMaterial, ProfileName } from "@/lib/supabase/types";

const STATUS_BADGE = {
  draft: "pending",
  approved_latest: "approved",
  superseded: "neutral",
} as const;

export function VersionsClient({
  products,
  formulas,
  versions,
  lines,
  rawMaterials,
  profiles,
}: {
  products: Product[];
  formulas: Formula[];
  versions: FormulaVersion[];
  lines: FormulaLine[];
  rawMaterials: RawMaterial[];
  profiles: ProfileName[];
}) {
  const t = useTranslations();
  const locale = useLocale();
  const productsWithFormula = useMemo(
    () => products.filter((p) => formulas.some((f) => f.product_id === p.id)),
    [products, formulas],
  );
  const [productId, setProductId] = useState(productsWithFormula[0]?.id ?? "");
  const [compareIds, setCompareIds] = useState<string[]>([]);

  const rmById = useMemo(() => new Map(rawMaterials.map((m) => [m.id, m])), [rawMaterials]);
  const profileById = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);

  const formulaId = formulas.find((f) => f.product_id === productId)?.id;
  const productVersions = useMemo(
    () => versions.filter((v) => v.formula_id === formulaId).sort((a, b) => b.version_no - a.version_no),
    [versions, formulaId],
  );

  function toggleCompare(id: string) {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  }

  const allIngredientIds = useMemo(() => {
    const ids = new Set<string>();
    for (const vid of compareIds) {
      for (const l of lines.filter((l) => l.formula_version_id === vid)) ids.add(l.raw_material_id);
    }
    return Array.from(ids);
  }, [compareIds, lines]);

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
              onClick={() => {
                setProductId(p.id);
                setCompareIds([]);
              }}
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
            <TableHead />
            <TableHead>{t("app.versionLabel")}</TableHead>
            <TableHead>{t("app.formulaStatusLabel")}</TableHead>
            <TableHead>{t("app.approvedByOnLabelShort")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {productVersions.map((v) => (
            <TableRow key={v.id}>
              <TableCell>
                <input type="checkbox" checked={compareIds.includes(v.id)} onChange={() => toggleCompare(v.id)} aria-label={t("menuFormulaManager.compareVersions")} />
              </TableCell>
              <TableCell>v{v.version_no}</TableCell>
              <TableCell>
                <Badge status={STATUS_BADGE[v.state]}>{t(`statusLabels.${v.state === "draft" ? "draft" : v.state === "approved_latest" ? "active" : "inactive"}`)}</Badge>
              </TableCell>
              <TableCell>
                {v.approved_by
                  ? `${profileById.get(v.approved_by)?.full_name ?? t("app.unknownUser")} — ${formatDate(v.approved_at ?? "", locale)}`
                  : "—"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {compareIds.length === 2 && (
        <Card>
          <CardContent className="pt-6">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("formLabels.rawMaterial")}</TableHead>
                  {compareIds.map((vid) => (
                    <TableHead key={vid}>v{versions.find((v) => v.id === vid)?.version_no}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {allIngredientIds.map((rmId) => (
                  <TableRow key={rmId}>
                    <TableCell>{rmById.get(rmId)?.name ?? "—"}</TableCell>
                    {compareIds.map((vid) => {
                      const line = lines.find((l) => l.formula_version_id === vid && l.raw_material_id === rmId);
                      return <TableCell key={vid}>{line ? `${Number(line.inclusion_percent).toFixed(3)}%` : "—"}</TableCell>;
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
