"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/lib/i18n/format-date";
import { EthiopianDateDisplay } from "@/components/shared/ethiopian-date-display";
import { formatDocNumber } from "@/lib/shared/doc-number";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmationDialog } from "@/components/states/confirmation-dialog";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { verifyReturn } from "@/lib/sales/actions";
import { ReceivePaymentDialog } from "../receive-payment-dialog";
import { RequestVoidDialog } from "./request-void-dialog";
import { DecideVoidDialog } from "./decide-void-dialog";
import { RecordReturnDialog } from "./record-return-dialog";
import { RecordRefundDialog } from "./record-refund-dialog";
import { FgQuantityDisplayClient } from "@/components/shared/fg-quantity-display-client";
import type {
  Sale,
  SaleLine,
  SalePayment,
  Delivery,
  TransportFee,
  VoidRequest,
  Return,
  Refund,
  Product,
} from "@/lib/supabase/types";

const SALE_STATUS_BADGE = { completed: "approved", void_requested: "pending", voided: "error" } as const;

export function SaleDetailClient({
  sale,
  balance,
  lines,
  products,
  payments,
  delivery,
  transportFee,
  voidRequest,
  returns,
  refunds,
  role,
  viewerId,
}: {
  sale: Sale;
  balance: number;
  lines: SaleLine[];
  products: Product[];
  payments: SalePayment[];
  delivery: Delivery | null;
  transportFee: TransportFee | null;
  voidRequest: VoidRequest | null;
  returns: Return[];
  refunds: Refund[];
  role: string | undefined;
  viewerId: string | undefined;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const { toast } = useToast();
  const productById = new Map(products.map((p) => [p.id, p]));

  const [requestVoidOpen, setRequestVoidOpen] = useState(false);
  const [voidDecision, setVoidDecision] = useState<boolean | null>(null);
  const [returnOpen, setReturnOpen] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);
  const [receivePaymentOpen, setReceivePaymentOpen] = useState(false);
  const [verifyingReturn, setVerifyingReturn] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const isSeller = role === "seller";
  const isMainAdmin = role === "main_admin";
  const totalBags = lines.reduce((sum, l) => sum + Number(l.bags), 0);
  const bagsReturned = returns.reduce((sum, r) => sum + Number(r.bags_returned), 0);
  const amountReceived = payments.reduce((sum, p) => sum + Number(p.amount), 0);
  const amountRefunded = refunds.reduce((sum, r) => sum + Number(r.amount), 0);

  async function handleVerify(returnId: string) {
    setVerifying(true);
    const result = await verifyReturn({ return_id: returnId });
    setVerifying(false);
    setVerifyingReturn(null);
    if ("error" in result) {
      toast({ title: result.error });
      return;
    }
    toast({ title: t("app.returnVerified") });
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">{formatDocNumber("S", sale.sale_no)}</h1>
          <p className="text-sm text-foreground/60">
            <EthiopianDateDisplay value={sale.sale_date} language={locale} /> · {t("formLabels.govReceiptNo")}: {sale.gov_receipt_no}
          </p>
        </div>
        <Badge status={SALE_STATUS_BADGE[sale.status]}>{t(`app.saleStatus.${sale.status}`)}</Badge>
      </div>

      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-3">
          <div>
            <p className="text-sm text-foreground/60">{t("formLabels.total")}</p>
            <p className="text-lg font-semibold">{Number(sale.total_amount).toLocaleString()}</p>
          </div>
          <div>
            <p className="text-sm text-foreground/60">{t("dashboardAndReports.balance")}</p>
            <p className="text-lg font-semibold">{balance.toLocaleString()}</p>
          </div>
          {sale.status === "completed" && balance > 0 && (isSeller || isMainAdmin) && (
            <div className="flex items-end">
              <Button size="sm" onClick={() => setReceivePaymentOpen(true)}>{t("app.receivePaymentTitle")}</Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-sm">{t("formLabels.bags")}</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("formLabels.product")}</TableHead>
                <TableHead>{t("formLabels.bags")}</TableHead>
                <TableHead>{t("menuManagement.sellingPrices")}</TableHead>
                <TableHead>{t("formLabels.total")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((l) => (
                <TableRow key={l.id}>
                  <TableCell>{productById.get(l.product_id)?.name ?? "—"}</TableCell>
                  <TableCell><FgQuantityDisplayClient bags={Number(l.bags)} packKg={productById.get(l.product_id)?.pack_kg ?? 50} /></TableCell>
                  <TableCell>{Number(l.price_per_bag).toLocaleString()}</TableCell>
                  <TableCell>{Number(l.line_total).toLocaleString()}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {payments.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-sm">{t("app.paymentsTitle")}</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("formLabels.date")}</TableHead>
                  <TableHead>{t("formLabels.paymentMethod")}</TableHead>
                  <TableHead>{t("app.amountReceivedLabel")}</TableHead>
                  <TableHead>{t("formLabels.reference")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>{formatDate(p.paid_at, locale)}</TableCell>
                    <TableCell>{t(`app.paymentMethod${p.method === "cash" ? "Cash" : "BankTransfer"}`)}</TableCell>
                    <TableCell>{Number(p.amount).toLocaleString()}</TableCell>
                    <TableCell>{p.reference ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {delivery && (
        <Card>
          <CardHeader><CardTitle className="text-sm">{t("app.deliveryTitle")}</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-1 text-sm">
            <p>{t("app.destinationLabel")}: {delivery.destination ?? "—"}</p>
            <p>{t("app.driverNameLabel")}: {delivery.driver_name ?? "—"}</p>
            {delivery.driver_paid_by === "customer_direct" ? (
              <p>{t("app.driverPaidByLabel")}: {t("app.driverPaidByCustomerDirect")} {delivery.direct_payment_note ? `— ${delivery.direct_payment_note}` : ""}</p>
            ) : (
              transportFee && (
                <p>{t("menuSeller.transportFee")}: {Number(transportFee.amount).toLocaleString()} ({t(`app.paymentMethod${transportFee.method === "cash" ? "Cash" : "BankTransfer"}`)})</p>
              )
            )}
          </CardContent>
        </Card>
      )}

      {sale.status === "completed" && !voidRequest && (isSeller || isMainAdmin) && (
        <Button variant="outline" className="self-start" onClick={() => setRequestVoidOpen(true)}>
          {t("app.requestVoidTitle")}
        </Button>
      )}

      {voidRequest && (
        <Card>
          <CardHeader><CardTitle className="text-sm">{t("app.voidRequestTitle")}</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <p>{t("formLabels.reason")}: {voidRequest.reason}</p>
            <p>{t("app.bagsHandedOverLabel")}: {voidRequest.bags_handed_over ? t("app.yesLabel") : t("app.noLabel")}</p>
            <Badge status={voidRequest.status === "pending" ? "pending" : voidRequest.status === "approved" ? "approved" : "error"}>
              {t(`statusLabels.${voidRequest.status}`)}
            </Badge>
            {voidRequest.decision_reason && <p>{t("app.decisionReasonLabel")}: {voidRequest.decision_reason}</p>}

            {voidRequest.status === "pending" && isMainAdmin && (
              <div className="flex gap-2">
                <Button size="sm" onClick={() => setVoidDecision(true)}>{t("buttonsAndActions.approve")}</Button>
                <Button size="sm" variant="outline" onClick={() => setVoidDecision(false)}>{t("buttonsAndActions.reject")}</Button>
              </div>
            )}

            {voidRequest.status === "approved" && voidRequest.bags_handed_over && (
              <div className="flex flex-col gap-3 border-t border-border pt-3">
                <p>{t("app.bagsReturnedLabel")}: {bagsReturned} / {totalBags}</p>
                {returns.map((r) => (
                  <div key={r.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                    <span>{r.bags_returned} {t("formLabels.bags")} — {t(r.condition === "fit_for_resale" ? "app.conditionFitForResale" : "app.conditionDamaged")}</span>
                    <div className="flex items-center gap-2">
                      <Badge status={r.status === "verified" ? "approved" : "pending"}>{t(`app.returnStatus.${r.status}`)}</Badge>
                      {r.status === "pending_verification" && isMainAdmin && (
                        <Button size="sm" onClick={() => setVerifyingReturn(r.id)}>{t("app.verifyLabel")}</Button>
                      )}
                    </div>
                  </div>
                ))}
                {bagsReturned < totalBags && isSeller && (
                  <Button size="sm" className="self-start" onClick={() => setReturnOpen(true)}>
                    {t("app.recordPhysicalReturnTitle")}
                  </Button>
                )}
              </div>
            )}

            {voidRequest.status === "approved" && (
              <div className="flex flex-col gap-3 border-t border-border pt-3">
                <p>{t("app.amountRefundedLabel")}: {amountRefunded.toLocaleString()} / {amountReceived.toLocaleString()}</p>
                {refunds.map((r) => (
                  <p key={r.id} className="text-foreground/60">
                    {Number(r.amount).toLocaleString()} ({t(`app.paymentMethod${r.method === "cash" ? "Cash" : "BankTransfer"}`)}) — {formatDate(r.created_at, locale)}
                  </p>
                ))}
                {amountRefunded < amountReceived && isMainAdmin && (
                  <Button size="sm" className="self-start" onClick={() => setRefundOpen(true)}>
                    {t("app.recordRefundTitle")}
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <RequestVoidDialog saleId={sale.id} open={requestVoidOpen} onOpenChange={setRequestVoidOpen} />
      {voidRequest && (
        <>
          <DecideVoidDialog
            voidRequestId={voidRequest.id}
            approved={voidDecision ?? true}
            isOwnRequest={voidRequest.requested_by === viewerId}
            open={voidDecision !== null}
            onOpenChange={(open) => !open && setVoidDecision(null)}
          />
          <RecordReturnDialog
            voidRequestId={voidRequest.id}
            maxBags={totalBags - bagsReturned}
            open={returnOpen}
            onOpenChange={setReturnOpen}
          />
          <RecordRefundDialog
            voidRequestId={voidRequest.id}
            maxAmount={amountReceived - amountRefunded}
            open={refundOpen}
            onOpenChange={setRefundOpen}
          />
        </>
      )}
      <ReceivePaymentDialog saleId={sale.id} balance={balance} open={receivePaymentOpen} onOpenChange={setReceivePaymentOpen} />
      <ConfirmationDialog
        open={verifyingReturn !== null}
        onOpenChange={(open) => !open && setVerifyingReturn(null)}
        title={t("app.verifyLabel")}
        description={t("app.verifyReturnConfirmBody")}
        confirmLabel={t("app.verifyLabel")}
        cancelLabel={t("buttonsAndActions.cancel")}
        onConfirm={() => verifyingReturn && handleVerify(verifyingReturn)}
        confirming={verifying}
      />
    </div>
  );
}
