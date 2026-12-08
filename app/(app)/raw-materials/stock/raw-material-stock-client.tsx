"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import { isRmLowStock } from "@/lib/stock/low-stock-rule";
import type { RmStockSummary } from "@/lib/supabase/types";

export type RmStockSummaryWithMin = RmStockSummary & { min_stock_kg: number | null };

export function RawMaterialStockClient({ rows }: { rows: RmStockSummaryWithMin[] }) {
  const t = useTranslations();
  const [search, setSearch] = useState("");

  const filtered = useMemo(
    () => rows.filter((r) => r.raw_material_name.toLowerCase().includes(search.trim().toLowerCase())),
    [rows, search],
  );

  if (rows.length === 0) {
    return <EmptyState title={t("app.noRawMaterialStockYet")} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <Input
        placeholder={t("navigationGeneral.search")}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="max-w-xs"
      />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("formLabels.rawMaterial")}</TableHead>
            <TableHead>{t("statusLabels.available")}</TableHead>
            <TableHead>{t("statusLabels.restricted")}</TableHead>
            <TableHead>{t("formLabels.kilograms")}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtered.map((r) => {
            const low = isRmLowStock(r.available_kg, r.min_stock_kg);
            return (
              <TableRow key={r.raw_material_id}>
                <TableCell>{r.raw_material_name}</TableCell>
                <TableCell className={low ? "font-medium text-status-error" : undefined}>
                  {r.available_kg.toLocaleString()} {low && `(${t("statusLabels.lowStock")})`}
                </TableCell>
                <TableCell>{r.restricted_kg.toLocaleString()}</TableCell>
                <TableCell>{r.total_kg.toLocaleString()}</TableCell>
                <TableCell>
                  <Link
                    href={`/raw-materials/stock/${r.raw_material_id}`}
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    {t("buttonsAndActions.viewDetails")}
                  </Link>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
