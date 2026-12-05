import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/i18n/format-date";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import type { Transfer, TransferLine, Product } from "@/lib/supabase/types";

const STATUS_BADGE = {
  in_transit: "pending",
  confirmed: "approved",
  count_mismatch: "error",
  cancelled: "neutral",
} as const;

/** P-14: every transfer this compound has sent, newest first. */
export default async function TransfersPage() {
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();

  const [{ data: transfers }, { data: lines }, { data: products }] = await Promise.all([
    supabase.from("transfers").select("*").order("created_at", { ascending: false }),
    supabase.from("transfer_lines").select("*"),
    supabase.from("products").select("*"),
  ]);

  const transferList = (transfers ?? []) as Transfer[];
  const lineList = (lines ?? []) as TransferLine[];
  const productById = new Map(((products ?? []) as Product[]).map((p) => [p.id, p]));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t("menuProduction.transfers")}</h1>
        <Button asChild>
          <Link href="/transfers/new">{t("menuProduction.createTransfer")}</Link>
        </Button>
      </div>

      {transferList.length === 0 ? (
        <EmptyState title={t("app.noTransfersYet")} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.date")}</TableHead>
              <TableHead>{t("formLabels.product")}</TableHead>
              <TableHead>{t("formLabels.bags")}</TableHead>
              <TableHead>{t("statusLabels.status")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {transferList.map((tr) => {
              const trLines = lineList.filter((l) => l.transfer_id === tr.id);
              return (
                <TableRow key={tr.id}>
                  <TableCell>{formatDate(tr.dispatch_at, locale)}</TableCell>
                  <TableCell>
                    {trLines.map((l) => productById.get(l.product_id)?.name ?? "—").join(", ")}
                  </TableCell>
                  <TableCell>{trLines.reduce((sum, l) => sum + Number(l.bags_sent), 0)}</TableCell>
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
      )}
    </div>
  );
}
