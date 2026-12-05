import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/i18n/format-date";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import type { FgStockSummary, FgVarianceHold } from "@/lib/supabase/types";

/**
 * P-11: finished-goods stock by product and location. Held-for-variance bags
 * are broken out separately and always labelled "Variance pending"/"rejected"
 * (approved plan item 4) -- never confused with a return or damaged goods.
 */
export default async function FinishedGoodsPage() {
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();

  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };
  const canCreateTransfer = profile?.role === "production" || profile?.role === "main_admin";

  const [{ data: summary }, { data: holds }] = await Promise.all([
    supabase.from("fg_stock_summary").select("*").order("product_name"),
    supabase.from("fg_variance_holds").select("*").order("batch_date", { ascending: false }),
  ]);

  const summaryList = (summary ?? []) as FgStockSummary[];
  const holdsList = (holds ?? []) as FgVarianceHold[];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t("menuProduction.finishedGoodsInventory")}</h1>
        {canCreateTransfer && (
          <Button asChild variant="outline">
            <Link href="/transfers">{t("menuProduction.createTransfer")}</Link>
          </Button>
        )}
      </div>

      {summaryList.length === 0 ? (
        <EmptyState title={t("app.noFinishedGoodsYet")} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.product")}</TableHead>
              <TableHead>{t("app.locationProductionArea")}</TableHead>
              <TableHead>{t("app.locationSellerWarehouse")}</TableHead>
              <TableHead>{t("app.locationHeldNotAvailable")}</TableHead>
              <TableHead>{t("formLabels.total")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {summaryList.map((row) => (
              <TableRow key={row.product_id}>
                <TableCell className="font-medium">{row.product_name}</TableCell>
                <TableCell>{row.production_area_bags}</TableCell>
                <TableCell>{row.seller_warehouse_bags}</TableCell>
                <TableCell>{row.held_not_available_bags}</TableCell>
                <TableCell className="font-semibold">{row.total_bags}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {holdsList.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t("app.varianceHoldsTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("formLabels.date")}</TableHead>
                  <TableHead>{t("formLabels.product")}</TableHead>
                  <TableHead>{t("formLabels.bags")}</TableHead>
                  <TableHead>{t("app.formulaStatusLabel")}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {holdsList.map((h) => (
                  <TableRow key={h.batch_id}>
                    <TableCell>{formatDate(h.batch_date, locale)}</TableCell>
                    <TableCell>{h.product_name}</TableCell>
                    <TableCell>{h.held_bags}</TableCell>
                    <TableCell>
                      <Badge status={h.variance_status === "variance_rejected" ? "error" : "pending"}>
                        {t(`app.varianceStatus.${h.variance_status}`)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Link href={`/production/batches/${h.batch_id}`} className="text-primary underline-offset-4 hover:underline">
                        {t("buttonsAndActions.viewDetails")}
                      </Link>
                    </TableCell>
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
