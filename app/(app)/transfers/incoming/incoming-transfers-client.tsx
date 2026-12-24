"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { EthiopianDateDisplay } from "@/components/shared/ethiopian-date-display";
import { formatDocNumber } from "@/lib/shared/doc-number";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import { ConfirmReceiptDialog } from "../confirm-receipt-dialog";
import { formatQuantityNumber } from "@/lib/units/quantity";
import type { Transfer, TransferLine, Product } from "@/lib/supabase/types";

const STATUS_BADGE = {
  in_transit: "pending",
  confirmed: "approved",
  count_mismatch: "error",
  cancelled: "neutral",
} as const;

/** S-17: transfers waiting for the Seller to confirm, plus recent history. */
export function IncomingTransfersClient({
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
  const [confirming, setConfirming] = useState<string | null>(null);
  const productById = new Map(products.map((p) => [p.id, p]));

  if (transfers.length === 0) {
    return <EmptyState title={t("app.noIncomingTransfers")} />;
  }

  return (
    <>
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
          {transfers.map((tr) => {
            const trLines = lines.filter((l) => l.transfer_id === tr.id);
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
                  {tr.status === "in_transit" && (
                    <Button size="sm" onClick={() => setConfirming(tr.id)}>
                      {t("app.confirmReceiptTitle")}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <ConfirmReceiptDialog
        transferId={confirming ?? ""}
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
      />
    </>
  );
}
