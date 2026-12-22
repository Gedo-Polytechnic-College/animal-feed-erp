import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import { FgQuantityDisplay } from "@/components/shared/fg-quantity-display";
import type { FgStockSummary } from "@/lib/supabase/types";

/**
 * Phase 4.1: bags per product in the seller warehouse only -- the
 * Seller's own stock view. fg_movements RLS (0016) already limits what
 * this role can see to location = 'seller_warehouse', so
 * fg_stock_summary's other location columns are correctly zero here
 * without any extra filtering; this page just doesn't render them.
 */
export default async function SellerStockPage() {
  const t = await getTranslations();
  const supabase = await createClient();
  const { data } = await supabase.from("fg_stock_summary").select("*").order("product_name");
  const rows = (data ?? []) as FgStockSummary[];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuSeller.stock")}</h1>

      {rows.length === 0 ? (
        <EmptyState title={t("app.noFinishedGoodsYet")} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.product")}</TableHead>
              <TableHead>{t("app.locationSellerWarehouse")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.product_id}>
                <TableCell className="font-medium">{row.product_name}</TableCell>
                <TableCell><FgQuantityDisplay bags={row.seller_warehouse_bags} packKg={row.pack_kg} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
