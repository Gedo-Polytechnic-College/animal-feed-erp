"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Product, Formula, FormulaVersion } from "@/lib/supabase/types";

export function FormulasListClient({
  products,
  formulas,
  versions,
}: {
  products: Product[];
  formulas: Formula[];
  versions: FormulaVersion[];
}) {
  const t = useTranslations();

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("formLabels.product")}</TableHead>
          <TableHead>{t("app.formulaStatusLabel")}</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {products.map((product) => {
          const formula = formulas.find((f) => f.product_id === product.id);
          const formulaVersions = formula ? versions.filter((v) => v.formula_id === formula.id) : [];
          const latest = formulaVersions.find((v) => v.state === "approved_latest");
          const hasDraft = formulaVersions.some((v) => v.state === "draft");

          return (
            <TableRow key={product.id}>
              <TableCell className="font-medium">{product.name}</TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1.5">
                  {latest && <Badge status="approved">{t("app.approvedVersionLabel", { n: latest.version_no })}</Badge>}
                  {hasDraft && <Badge status="pending">{t("statusLabels.draft")}</Badge>}
                  {!latest && !hasDraft && <Badge status="neutral">{t("app.noFormulaYet")}</Badge>}
                </div>
              </TableCell>
              <TableCell>
                <Link href={`/formulas/${product.id}`} className="text-primary underline-offset-4 hover:underline">
                  {t("buttonsAndActions.viewDetails")}
                </Link>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
