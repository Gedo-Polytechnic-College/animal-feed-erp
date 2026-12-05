import { getLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/i18n/format-date";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import type { PriceProposal, Product, Customer } from "@/lib/supabase/types";

/** M-10: every decided price proposal (approved and rejected), newest first. */
export default async function PriceHistoryPage() {
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();

  const [{ data: decided }, { data: products }, { data: customers }] = await Promise.all([
    supabase.from("price_proposals").select("*").neq("status", "pending").order("decided_at", { ascending: false }),
    supabase.from("products").select("*"),
    supabase.from("customers").select("*"),
  ]);

  const list = (decided ?? []) as PriceProposal[];
  const productById = new Map(((products ?? []) as Product[]).map((p) => [p.id, p]));
  const customerById = new Map(((customers ?? []) as Customer[]).map((c) => [c.id, c]));

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{t("menuManagement.priceHistory")}</h1>
      {list.length === 0 ? (
        <EmptyState title={t("app.noPriceHistoryYet")} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("formLabels.date")}</TableHead>
              <TableHead>{t("formLabels.product")}</TableHead>
              <TableHead>{t("app.standardOrCustomerLabel")}</TableHead>
              <TableHead>{t("menuManagement.sellingPrices")}</TableHead>
              <TableHead>{t("statusLabels.status")}</TableHead>
              <TableHead>{t("formLabels.reason")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((p) => (
              <TableRow key={p.id}>
                <TableCell>{p.decided_at ? formatDate(p.decided_at, locale) : "—"}</TableCell>
                <TableCell className="font-medium">{productById.get(p.product_id)?.name ?? "—"}</TableCell>
                <TableCell>{p.customer_id ? customerById.get(p.customer_id)?.name ?? "—" : t("app.standardPriceOptionLabel")}</TableCell>
                <TableCell>{Number(p.price_per_bag).toLocaleString()}</TableCell>
                <TableCell>
                  <Badge status={p.status === "approved" ? "approved" : "error"}>
                    {p.status === "approved" ? t("statusLabels.approved") : t("statusLabels.rejected")}
                  </Badge>
                  {p.is_override && <Badge status="pending" className="ml-1">{t("app.adminOverrideLabel")}</Badge>}
                </TableCell>
                <TableCell>{p.decision_reason ?? p.override_reason ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
