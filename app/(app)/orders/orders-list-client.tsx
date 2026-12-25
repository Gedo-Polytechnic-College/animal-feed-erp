"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { EthiopianDateDisplay } from "@/components/shared/ethiopian-date-display";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import { useToast } from "@/hooks/use-toast";
import { cancelCustomerOrder } from "@/lib/customer-orders/actions";
import { FgQuantityDisplayClient } from "@/components/shared/fg-quantity-display-client";
import type { CustomerOrder, CustomerName, Product, CustomerOrderStatus } from "@/lib/supabase/types";

const STATUS_BADGE: Record<CustomerOrderStatus, "pending" | "approved" | "neutral"> = {
  open: "pending",
  fulfilled: "approved",
  cancelled: "neutral",
};

export function OrdersListClient({
  orders,
  customers,
  products,
  canCancel,
  locale,
}: {
  orders: CustomerOrder[];
  customers: CustomerName[];
  products: Product[];
  canCancel: boolean;
  locale: string;
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [statusFilter, setStatusFilter] = useState<"all" | CustomerOrderStatus>("open");
  const [cancelTarget, setCancelTarget] = useState<CustomerOrder | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const customerById = new Map(customers.map((c) => [c.id, c]));
  const productById = new Map(products.map((p) => [p.id, p]));

  const filtered = useMemo(
    () => (statusFilter === "all" ? orders : orders.filter((o) => o.status === statusFilter)),
    [orders, statusFilter],
  );

  function handleCancel() {
    if (!cancelTarget) return;
    setError(null);
    startTransition(async () => {
      const result = await cancelCustomerOrder(cancelTarget.id, reason);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setCancelTarget(null);
      setReason("");
      toast({ title: t("app.orderCancelledTitle") });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <select
        value={statusFilter}
        onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
        className="h-10 w-fit rounded-md border border-border bg-surface px-3 text-sm"
      >
        <option value="open">{t("app.orderStatus.open")}</option>
        <option value="fulfilled">{t("app.orderStatus.fulfilled")}</option>
        <option value="cancelled">{t("app.orderStatus.cancelled")}</option>
        <option value="all">{t("dashboardAndReports.all")}</option>
      </select>

      {filtered.length === 0 ? (
        <EmptyState title={t("app.noCustomerOrdersYet")} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("menuSeller.customers")}</TableHead>
              <TableHead>{t("formLabels.product")}</TableHead>
              <TableHead>{t("formLabels.bags")}</TableHead>
              <TableHead>{t("formLabels.neededByDate")}</TableHead>
              <TableHead>{t("statusLabels.status")}</TableHead>
              {canCancel && <TableHead />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((o) => (
              <TableRow key={o.id}>
                <TableCell>{customerById.get(o.customer_id)?.name ?? t("app.unknownCustomer")}</TableCell>
                <TableCell>{productById.get(o.product_id)?.name ?? "—"}</TableCell>
                <TableCell><FgQuantityDisplayClient bags={o.bags} packKg={productById.get(o.product_id)?.pack_kg ?? 50} /></TableCell>
                <TableCell>{o.needed_by_date ? <EthiopianDateDisplay value={o.needed_by_date} language={locale} /> : "—"}</TableCell>
                <TableCell>
                  <Badge status={STATUS_BADGE[o.status]}>{t(`app.orderStatus.${o.status}`)}</Badge>
                </TableCell>
                {canCancel && (
                  <TableCell>
                    {o.status === "open" && (
                      <Button variant="outline" size="sm" onClick={() => setCancelTarget(o)}>
                        {t("app.cancelOrderTitle")}
                      </Button>
                    )}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {cancelTarget && (
        <div className="flex flex-col gap-2 rounded-md border border-border p-4">
          <p className="text-sm font-medium">{t("app.cancelOrderTitle")}</p>
          <Input
            placeholder={t("formLabels.reason")}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {error && <p className="text-sm text-status-error">{error}</p>}
          <div className="flex gap-2">
            <Button size="sm" onClick={handleCancel} disabled={isPending || !reason.trim()}>
              {t("buttonsAndActions.confirm")}
            </Button>
            <Button size="sm" variant="outline" onClick={() => { setCancelTarget(null); setReason(""); }} disabled={isPending}>
              {t("buttonsAndActions.cancel")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
