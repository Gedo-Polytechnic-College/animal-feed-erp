"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { EthiopianDateDisplay } from "@/components/shared/ethiopian-date-display";
import { formatDocNumber } from "@/lib/shared/doc-number";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import { formatQuantityNumber } from "@/lib/units/quantity";
import type { Transfer, TransferLine, Product } from "@/lib/supabase/types";

const STATUS_BADGE = {
  in_transit: "pending",
  confirmed: "approved",
  count_mismatch: "error",
  cancelled: "neutral",
} as const;

export function TransfersListClient({
  transfers,
  lines,
  products,
}: {
  transfers: Transfer[];
  lines: TransferLine[];
  products: Product[];
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [search, setSearch] = useState("");

  const productById = new Map(products.map((p) => [p.id, p]));
  const linesByTransfer = (transferId: string) => lines.filter((l) => l.transfer_id === transferId);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return transfers;
    return transfers.filter((tr) => {
      const productNames = lines
        .filter((l) => l.transfer_id === tr.id)
        .map((l) => products.find((p) => p.id === l.product_id)?.name ?? "")
        .join(" ")
        .toLowerCase();
      return productNames.includes(q) || formatDocNumber("T", tr.transfer_no).toLowerCase().includes(q);
    });
  }, [transfers, search, lines, products]);

  if (transfers.length === 0) {
    return <EmptyState title={t("app.noTransfersYet")} />;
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
            <TableHead>{t("formLabels.transferNo")}</TableHead>
            <TableHead>{t("formLabels.date")}</TableHead>
            <TableHead>{t("formLabels.product")}</TableHead>
            <TableHead>{t("formLabels.bags")}</TableHead>
            <TableHead>{t("statusLabels.status")}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtered.map((tr) => {
            const trLines = linesByTransfer(tr.id);
            return (
              <TableRow key={tr.id}>
                <TableCell className="font-mono">{formatDocNumber("T", tr.transfer_no)}</TableCell>
                <TableCell><EthiopianDateDisplay value={tr.dispatch_at} language={locale} /></TableCell>
                <TableCell>{trLines.map((l) => productById.get(l.product_id)?.name ?? "—").join(", ")}</TableCell>
                <TableCell>
                  {(() => {
                    const totalBags = trLines.reduce((sum, l) => sum + Number(l.bags_sent), 0);
                    const totalKg = trLines.reduce((sum, l) => sum + Number(l.bags_sent) * (productById.get(l.product_id)?.pack_kg ?? 50), 0);
                    return t("app.quantityEqualsLabel", {
                      primary: formatQuantityNumber(totalKg),
                      primaryUnit: t("app.unitKg"),
                      secondary: formatQuantityNumber(totalBags),
                      secondaryUnit: t("app.unitBags"),
                    });
                  })()}
                </TableCell>
                <TableCell>
                  <Badge status={STATUS_BADGE[tr.status]}>{t(`app.transferStatus.${tr.status}`)}</Badge>
                </TableCell>
                <TableCell>
                  <Link href={`/transfers/${tr.id}`} className="text-primary underline-offset-4 hover:underline">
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
