"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import type { RawMaterial, RawMaterialWac } from "@/lib/supabase/types";

function PriceCell({ value }: { value: number | null | undefined }) {
  const t = useTranslations();
  if (value === null || value === undefined) return <Badge status="pending">{t("app.pendingNoPurchasesYet")}</Badge>;
  return <span>{value.toLocaleString()}</span>;
}

export function IngredientsListClient({ rawMaterials, wac }: { rawMaterials: RawMaterial[]; wac: RawMaterialWac[] }) {
  const t = useTranslations();
  const [search, setSearch] = useState("");
  const wacById = new Map(wac.map((w) => [w.raw_material_id, w]));

  const filtered = useMemo(
    () =>
      rawMaterials.filter((rm) =>
        rm.name.toLowerCase().includes(search.trim().toLowerCase()),
      ),
    [rawMaterials, search],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          placeholder={t("navigationGeneral.search")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs"
        />
        <Button asChild className="ml-auto">
          <Link href="/ingredients/new">{t("menuFormulaManager.addIngredient")}</Link>
        </Button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={t("app.noIngredientsYet")}
          actionLabel={t("menuFormulaManager.addIngredient")}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.ingredient")}</TableHead>
              <TableHead>{t("app.unit")}</TableHead>
              <TableHead>{t("app.wacLabel")}</TableHead>
              <TableHead>{t("app.latestPriceLabel")}</TableHead>
              <TableHead>{t("statusLabels.active")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((rm) => (
              <TableRow key={rm.id}>
                <TableCell>{rm.name}</TableCell>
                <TableCell>{rm.unit}</TableCell>
                <TableCell>
                  <PriceCell value={wacById.get(rm.id)?.wac_per_kg} />
                </TableCell>
                <TableCell>
                  <PriceCell value={wacById.get(rm.id)?.latest_price_per_kg} />
                </TableCell>
                <TableCell>
                  <Badge status={rm.active ? "approved" : "neutral"}>
                    {rm.active ? t("statusLabels.active") : t("statusLabels.inactive")}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Link href={`/ingredients/${rm.id}`} className="text-primary underline-offset-4 hover:underline">
                    {t("buttonsAndActions.viewDetails")}
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
