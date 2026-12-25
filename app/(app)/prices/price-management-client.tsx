"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/lib/i18n/format-date";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/states/empty-state";
import { ProposePriceDialog } from "./propose-price-dialog";
import { DecidePriceDialog } from "./decide-price-dialog";
import type { PriceProposal, ActivePrice, Product, Customer } from "@/lib/supabase/types";

/** M-08/MM-06: pending proposals, active prices, and (when canDecide)
 * the approve/reject actions. Q6: nobody approves their own proposal,
 * except User 5 as an Admin override, with a reason. */
export function PriceManagementClient({
  proposals,
  activePrices,
  products,
  customers,
  currentUserId,
  canPropose,
  canDecide,
}: {
  proposals: PriceProposal[];
  activePrices: ActivePrice[];
  products: Product[];
  customers: Customer[];
  currentUserId: string;
  canPropose: boolean;
  canDecide: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [proposeOpen, setProposeOpen] = useState(false);
  const [decision, setDecision] = useState<{ proposal: PriceProposal; approved: boolean } | null>(null);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const customerById = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  // A deactivated product keeps its existing price (remaining stock is
  // still sellable at it), but a NEW proposal is for an active product
  // only -- new_customer_order/save_batch/propose_price already enforce
  // this server-side too.
  const activeProducts = useMemo(() => products.filter((p) => p.active), [products]);

  return (
    <div className="flex flex-col gap-4">
      {canPropose && (
        <div className="flex justify-end">
          <Button onClick={() => setProposeOpen(true)}>{t("menuManagement.proposePrice")}</Button>
        </div>
      )}

      {(canPropose || canDecide) && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t("app.pendingPriceProposalsTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            {proposals.length === 0 ? (
              <EmptyState title={t("app.noPendingPriceProposals")} />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("formLabels.product")}</TableHead>
                    <TableHead>{t("app.standardOrCustomerLabel")}</TableHead>
                    <TableHead>{t("menuManagement.sellingPrices")}</TableHead>
                    <TableHead>{t("formLabels.reason")}</TableHead>
                    {canDecide && <TableHead />}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {proposals.map((p) => {
                    const isOwn = p.proposed_by === currentUserId;
                    return (
                      <TableRow key={p.id}>
                        <TableCell className="font-medium">{productById.get(p.product_id)?.name ?? "—"}</TableCell>
                        <TableCell>
                          {p.customer_id ? customerById.get(p.customer_id)?.name ?? "—" : t("app.standardPriceOptionLabel")}
                        </TableCell>
                        <TableCell>{Number(p.price_per_bag).toLocaleString()}</TableCell>
                        <TableCell>{p.reason}</TableCell>
                        {canDecide && (
                          <TableCell>
                            <div className="flex gap-2">
                              <Button size="sm" onClick={() => setDecision({ proposal: p, approved: true })}>
                                {isOwn ? t("app.adminOverrideLabel") : t("buttonsAndActions.approve")}
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => setDecision({ proposal: p, approved: false })}>
                                {t("buttonsAndActions.reject")}
                              </Button>
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("app.activePricesTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          {activePrices.length === 0 ? (
            <EmptyState title={t("app.noActivePricesYet")} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("formLabels.product")}</TableHead>
                  <TableHead>{t("app.standardOrCustomerLabel")}</TableHead>
                  <TableHead>{t("menuManagement.sellingPrices")}</TableHead>
                  <TableHead>{t("app.pricePerKgLabel")}</TableHead>
                  <TableHead>{t("formLabels.date")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {activePrices.map((ap) => {
                  const product = productById.get(ap.product_id);
                  const packKg = product?.pack_kg;
                  return (
                    <TableRow key={ap.id}>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          {product?.name ?? "—"}
                          {product && !product.active && (
                            <Badge status="pending">{t("app.inactiveProductSellRemainingBadge")}</Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        {ap.customer_id ? (
                          <Badge status="neutral">{customerById.get(ap.customer_id)?.name ?? "—"}</Badge>
                        ) : (
                          t("app.standardPriceOptionLabel")
                        )}
                      </TableCell>
                      <TableCell>{Number(ap.price_per_bag).toLocaleString()}</TableCell>
                      <TableCell>{packKg ? (Number(ap.price_per_bag) / packKg).toLocaleString(undefined, { maximumFractionDigits: 2 }) : "—"}</TableCell>
                      <TableCell>{formatDate(ap.effective_from, locale)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {canPropose && (
        <ProposePriceDialog open={proposeOpen} onOpenChange={setProposeOpen} products={activeProducts} customers={customers} />
      )}
      {canDecide && (
        <DecidePriceDialog
          proposal={decision?.proposal ?? null}
          approved={decision?.approved ?? true}
          isOwnProposal={decision ? decision.proposal.proposed_by === currentUserId : false}
          open={decision !== null}
          onOpenChange={(open) => !open && setDecision(null)}
        />
      )}
    </div>
  );
}
