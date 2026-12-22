import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import { FgQuantityDisplay } from "@/components/shared/fg-quantity-display";
import type { FgStockSummary } from "@/lib/supabase/types";

/**
 * P-11: finished-goods stock by product and location. held_not_available
 * is no longer fed by batch variance (0091, warning-only) -- it still
 * holds non-resalable returns (verify_return, 0060).
 */
export default async function FinishedGoodsPage() {
  const t = await getTranslations();
  const supabase = await createClient();

  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };
  const canCreateTransfer = profile?.role === "production" || profile?.role === "main_admin";

  const { data: summary } = await supabase.from("fg_stock_summary").select("*").order("product_name");

  const summaryList = (summary ?? []) as FgStockSummary[];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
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
                <TableCell><FgQuantityDisplay bags={row.production_area_bags} packKg={row.pack_kg} /></TableCell>
                <TableCell><FgQuantityDisplay bags={row.seller_warehouse_bags} packKg={row.pack_kg} /></TableCell>
                <TableCell><FgQuantityDisplay bags={row.held_not_available_bags} packKg={row.pack_kg} /></TableCell>
                <TableCell className="font-semibold"><FgQuantityDisplay bags={row.total_bags} packKg={row.pack_kg} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
