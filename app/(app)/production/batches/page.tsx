import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/i18n/format-date";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import { FgQuantityDisplay } from "@/components/shared/fg-quantity-display";
import type { Batch, Product } from "@/lib/supabase/types";

const STATUS_BADGE = {
  ok: "approved",
  over_limit: "pending",
  variance_pending: "pending",
  variance_approved: "approved",
  variance_rejected: "error",
} as const;

/** P-08: every recorded batch, newest first, with its variance status. */
export default async function ProductionBatchesPage() {
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();
  const [{ data: batches }, { data: products }] = await Promise.all([
    supabase.from("batches").select("*").order("created_at", { ascending: false }),
    supabase.from("products").select("*"),
  ]);
  const productById = new Map(((products ?? []) as Product[]).map((p) => [p.id, p]));
  const list = (batches ?? []) as Batch[];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t("menuProduction.productionBatches")}</h1>
        <Button asChild>
          <Link href="/production/batches/new">{t("menuProduction.newProductionBatch")}</Link>
        </Button>
      </div>

      {list.length === 0 ? (
        <EmptyState title={t("app.noBatchesYet")} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.date")}</TableHead>
              <TableHead>{t("formLabels.product")}</TableHead>
              <TableHead>{t("dashboardAndReports.bagsProduced")}</TableHead>
              <TableHead>{t("app.formulaStatusLabel")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((b) => (
              <TableRow key={b.id}>
                <TableCell>{formatDate(b.batch_date, locale)}</TableCell>
                <TableCell>{productById.get(b.product_id)?.name ?? "—"}</TableCell>
                <TableCell><FgQuantityDisplay bags={Number(b.bags_produced)} packKg={productById.get(b.product_id)?.pack_kg ?? 50} /></TableCell>
                <TableCell>
                  <Badge status={STATUS_BADGE[b.variance_status]}>{t(`app.varianceStatus.${b.variance_status}`)}</Badge>
                </TableCell>
                <TableCell>
                  <Link href={`/production/batches/${b.id}`} className="text-primary underline-offset-4 hover:underline">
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
