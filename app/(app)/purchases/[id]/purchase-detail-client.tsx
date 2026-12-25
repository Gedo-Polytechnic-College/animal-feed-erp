"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/lib/i18n/format-date";
import { EthiopianDateDisplay } from "@/components/shared/ethiopian-date-display";
import { formatDocNumber } from "@/lib/shared/doc-number";
import { OverrideReasonField } from "@/components/shared/override-reason-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import {
  approvePurchase,
  rejectPurchase,
  proposeResolution,
  decideResolution,
  recordSupplierPayment,
  proposeCloseDelivery,
  closeDelivery,
} from "@/lib/purchases/actions";
import {
  PURCHASE_STATUS_META,
  RESOLUTION_STATUS_META,
  RESOLUTION_TYPE_KEY,
  PAYMENT_STATUS_META,
  OVERPAID_LABEL_META,
} from "@/lib/purchases/status-labels";
import type {
  Purchase,
  PurchaseApproval,
  PurchaseResolution,
  PurchasePayable,
  RawMaterial,
  RmReceipt,
  ResolutionType,
  Supplier,
  SupplierPayment,
  UserRole,
} from "@/lib/supabase/types";

type BadgeStatus = "neutral" | "pending" | "approved" | "error" | "restricted" | "info";

export function PurchaseDetailClient({
  purchase,
  material,
  supplier,
  approvals,
  receipts,
  resolutions,
  payable,
  payments,
  correctedFrom,
  correctedTo,
  viewerRole,
  viewerId,
  proposedCloseByRole,
}: {
  purchase: Purchase;
  material: RawMaterial;
  supplier: Supplier;
  approvals: PurchaseApproval[];
  receipts: RmReceipt[];
  resolutions: PurchaseResolution[];
  payable: PurchasePayable | null;
  payments: SupplierPayment[];
  correctedFrom: Purchase | null;
  correctedTo: Purchase[];
  viewerRole: UserRole | null;
  viewerId: string | null;
  proposedCloseByRole: string | null;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const isCreator = viewerId === purchase.created_by;
  const isManagement = viewerRole === "management";
  const isMainAdmin = viewerRole === "main_admin";
  const statusMeta = PURCHASE_STATUS_META[purchase.status];
  const requiredApproverRole = purchase.status === "waiting_u5" ? "main_admin" : purchase.status === "waiting_u4" ? "management" : null;
  const canDecideNormally = requiredApproverRole !== null && viewerRole === requiredApproverRole && !isCreator;
  const canOverride = isMainAdmin && isCreator && (purchase.status === "waiting_u5" || purchase.status === "waiting_u4");

  const [rejectReason, setRejectReason] = useState("");
  const [rejectOpen, setRejectOpen] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");

  function refresh() {
    router.refresh();
  }

  function handleApprove(reason?: string) {
    setError(null);
    startTransition(async () => {
      const result = await approvePurchase(purchase.id, reason);
      if ("error" in result) { setError(result.error); return; }
      toast({ title: t("buttonsAndActions.approve") });
      refresh();
    });
  }

  function handleReject() {
    setError(null);
    startTransition(async () => {
      const result = await rejectPurchase(purchase.id, rejectReason);
      if ("error" in result) { setError(result.error); return; }
      setRejectOpen(false);
      toast({ title: t("buttonsAndActions.reject") });
      refresh();
    });
  }

  // Resolution proposal form state (rejected_goods_held)
  const [resolutionType, setResolutionType] = useState<ResolutionType>("return_to_supplier");
  const [proposedQty, setProposedQty] = useState("");
  const [acceptedQty, setAcceptedQty] = useState("");
  const [correctedPurchaseId, setCorrectedPurchaseId] = useState(correctedTo[0]?.id ?? "");
  const [resolutionReason, setResolutionReason] = useState("");

  function handleProposeResolution() {
    setError(null);
    startTransition(async () => {
      const result = await proposeResolution({
        purchase_id: purchase.id,
        resolution_type: resolutionType,
        proposed_quantity_kg: Number(proposedQty),
        accepted_quantity_kg: acceptedQty ? Number(acceptedQty) : 0,
        corrected_purchase_id: ["accept_under_corrected_purchase", "partial_return_partial_accept"].includes(resolutionType)
          ? correctedPurchaseId || undefined
          : undefined,
        reason: resolutionReason,
      });
      if ("error" in result) { setError(result.error); return; }
      toast({ title: t("buttonsAndActions.proposeResolution") });
      setProposedQty(""); setAcceptedQty(""); setResolutionReason("");
      refresh();
    });
  }

  const [decisionReason, setDecisionReason] = useState("");
  const [resolutionOverrideReason, setResolutionOverrideReason] = useState("");
  function handleDecideResolution(resolutionId: string, approve: boolean, isOwnProposal: boolean) {
    setError(null);
    startTransition(async () => {
      const result = await decideResolution(
        resolutionId,
        approve,
        decisionReason,
        isOwnProposal ? resolutionOverrideReason : undefined,
      );
      if ("error" in result) { setError(result.error); return; }
      toast({ title: t("buttonsAndActions.decide") });
      setDecisionReason("");
      setResolutionOverrideReason("");
      refresh();
    });
  }

  // Payment dialog (main_admin only)
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentError, setPaymentError] = useState<string | null>(null);

  function handleRecordPayment() {
    setPaymentError(null);
    startTransition(async () => {
      const result = await recordSupplierPayment({
        purchase_id: purchase.id,
        amount: Number(paymentAmount),
        reference: paymentReference || undefined,
      });
      if ("error" in result) { setPaymentError(result.error); return; }
      setPaymentOpen(false);
      setPaymentAmount("");
      setPaymentReference("");
      toast({ title: t("buttonsAndActions.recordSupplierPayment") });
      refresh();
    });
  }

  // Delivery closure
  const [closeReason, setCloseReason] = useState("");
  const canCloseDelivery = payable?.receipt_status === "partly_received" && !payable.delivery_closed;

  function handleProposeClose() {
    setError(null);
    startTransition(async () => {
      const result = await proposeCloseDelivery(purchase.id, closeReason);
      if ("error" in result) { setError(result.error); return; }
      toast({ title: t("buttonsAndActions.proposeCloseDelivery") });
      setCloseReason("");
      refresh();
    });
  }
  function handleClose() {
    setError(null);
    startTransition(async () => {
      const result = await closeDelivery(purchase.id, closeReason);
      if ("error" in result) { setError(result.error); return; }
      toast({ title: t("buttonsAndActions.closeDelivery") });
      setCloseReason("");
      refresh();
    });
  }

  const proposedResolution = resolutions.find((r) => r.status === "proposed");

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>{formatDocNumber("P", purchase.purchase_no)} — {material.name} — {supplier.name}</CardTitle>
          <Badge status={statusMeta.badge as BadgeStatus}>{t(statusMeta.key)}</Badge>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <div><p className="text-xs text-foreground/60">{t("formLabels.quantity")}</p><p>{purchase.quantity_kg} kg</p></div>
          <div><p className="text-xs text-foreground/60">{t("formLabels.unitPrice")}</p><p>{purchase.unit_price}</p></div>
          <div><p className="text-xs text-foreground/60">{t("formLabels.totalPrice")}</p><p>{(purchase.quantity_kg * purchase.unit_price).toLocaleString()}</p></div>
          {correctedFrom && (
            <div className="sm:col-span-3">
              <p className="text-xs text-foreground/60">{t("app.correctedCopyOfLabel")}</p>
              <Link href={`/purchases/${correctedFrom.id}`} className="text-primary underline-offset-4 hover:underline">
                {correctedFrom.quantity_kg} kg @ {correctedFrom.unit_price}
              </Link>
            </div>
          )}
          {correctedTo.length > 0 && (
            <div className="sm:col-span-3">
              <p className="text-xs text-foreground/60">{t("buttonsAndActions.createCorrectedCopy")}</p>
              {correctedTo.map((c) => (
                <Link key={c.id} href={`/purchases/${c.id}`} className="block text-primary underline-offset-4 hover:underline">
                  {c.quantity_kg} kg @ {c.unit_price}
                </Link>
              ))}
            </div>
          )}
          <p className="text-sm text-foreground/60 sm:col-span-3">{t("app.paymentRecordedByMainManagement")}</p>
        </CardContent>
      </Card>

      {error && <p className="text-sm text-status-error">{error}</p>}

      {/* Approve / reject (the countersigning manager, or User 5's own Admin override) */}
      {(canDecideNormally || canOverride) && (
        <Card>
          <CardContent className="flex flex-col gap-3 pt-6">
            {canOverride && (
              <OverrideReasonField
                value={overrideReason}
                onChange={setOverrideReason}
                note={t("app.adminOverrideNote")}
              />
            )}
            <div className="flex gap-2">
              <Button
                onClick={() => handleApprove(canOverride ? overrideReason : undefined)}
                disabled={isPending || (canOverride && !overrideReason.trim())}
              >
                {t("buttonsAndActions.approve")}
              </Button>
              {canDecideNormally && (
                <Button variant="outline" onClick={() => setRejectOpen(true)} disabled={isPending}>
                  {t("buttonsAndActions.reject")}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Rejected, no goods: offer a corrected copy */}
      {purchase.status === "rejected" && (isManagement || isMainAdmin) && (
        <Card>
          <CardContent className="pt-6">
            <Button asChild>
              <Link href={`/purchases/new?correctedFrom=${purchase.id}`}>{t("buttonsAndActions.createCorrectedCopy")}</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Rejected, goods held: propose / decide a resolution */}
      {purchase.status === "rejected_goods_held" && (
        <Card>
          <CardHeader><CardTitle className="text-sm">{t("app.resolutionsTitle")}</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-4">
            {resolutions.length === 0 && <p className="text-sm text-foreground/60">{t("app.noResolutionsYet")}</p>}
            {resolutions.map((r) => (
              <div key={r.id} className="rounded-md border border-border p-3 text-sm">
                <div className="flex items-center justify-between">
                  <span>{t(RESOLUTION_TYPE_KEY[r.resolution_type])} — {r.proposed_quantity_kg} kg</span>
                  <Badge status={RESOLUTION_STATUS_META[r.status].badge as BadgeStatus}>{t(RESOLUTION_STATUS_META[r.status].key)}</Badge>
                </div>
                <p className="text-foreground/60">{r.reason}</p>
                {isMainAdmin && r.status === "proposed" && (() => {
                  const isOwnProposal = r.proposed_by === viewerId;
                  return (
                    <div className="mt-2 flex flex-col gap-2">
                      <Input placeholder={t("app.overrideReason")} value={decisionReason} onChange={(e) => setDecisionReason(e.target.value)} />
                      {isOwnProposal && (
                        <OverrideReasonField
                          value={resolutionOverrideReason}
                          onChange={setResolutionOverrideReason}
                          note={t("app.resolutionOverrideReasonBody")}
                          id={`resolution-override-reason-${r.id}`}
                        />
                      )}
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          onClick={() => handleDecideResolution(r.id, true, isOwnProposal)}
                          disabled={isPending || !decisionReason.trim() || (isOwnProposal && !resolutionOverrideReason.trim())}
                        >
                          {t("buttonsAndActions.approve")}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDecideResolution(r.id, false, isOwnProposal)}
                          disabled={isPending || !decisionReason.trim() || (isOwnProposal && !resolutionOverrideReason.trim())}
                        >
                          {t("buttonsAndActions.reject")}
                        </Button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            ))}

            {(isManagement || isMainAdmin) && !proposedResolution && (
              <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label>{t("formLabels.resolutionType")}</Label>
                  <select
                    value={resolutionType}
                    onChange={(e) => setResolutionType(e.target.value as ResolutionType)}
                    className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
                  >
                    <option value="return_to_supplier">{t("app.resolutionReturnToSupplier")}</option>
                    <option value="accept_under_corrected_purchase">{t("app.resolutionAcceptUnderCorrected")}</option>
                    <option value="write_off_loss">{t("app.resolutionWriteOffLoss")}</option>
                    <option value="partial_return_partial_accept">{t("app.resolutionPartialReturnPartialAccept")}</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>{t("formLabels.proposedQuantity")}</Label>
                  <Input type="number" min="0" step="0.001" value={proposedQty} onChange={(e) => setProposedQty(e.target.value)} />
                </div>
                {(resolutionType === "accept_under_corrected_purchase" || resolutionType === "partial_return_partial_accept") && (
                  <>
                    <div className="flex flex-col gap-1.5">
                      <Label>{t("formLabels.acceptedQuantity")}</Label>
                      <Input type="number" min="0" step="0.001" value={acceptedQty} onChange={(e) => setAcceptedQty(e.target.value)} />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label>{t("formLabels.correctedPurchase")}</Label>
                      {correctedTo.length === 0 ? (
                        <Button asChild variant="outline" size="sm">
                          <Link href={`/purchases/new?correctedFrom=${purchase.id}`}>{t("buttonsAndActions.createCorrectedCopy")}</Link>
                        </Button>
                      ) : (
                        <select
                          value={correctedPurchaseId}
                          onChange={(e) => setCorrectedPurchaseId(e.target.value)}
                          className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
                        >
                          {correctedTo.map((c) => (
                            <option key={c.id} value={c.id}>{c.quantity_kg} kg @ {c.unit_price}</option>
                          ))}
                        </select>
                      )}
                    </div>
                  </>
                )}
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label>{t("formLabels.reason")}</Label>
                  <Input value={resolutionReason} onChange={(e) => setResolutionReason(e.target.value)} />
                </div>
                <Button onClick={handleProposeResolution} disabled={isPending || !proposedQty || !resolutionReason.trim()} className="sm:w-fit">
                  {t("buttonsAndActions.proposeResolution")}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle className="text-sm">{t("app.approvalsTitle")}</CardTitle></CardHeader>
        <CardContent>
          {approvals.length === 0 ? <p className="text-sm text-foreground/60">—</p> : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("formLabels.date")}</TableHead>
                  <TableHead>{t("formLabels.role")}</TableHead>
                  <TableHead>{t("buttonsAndActions.approve")}</TableHead>
                  <TableHead>{t("formLabels.reason")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {approvals.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>{new Date(a.created_at).toLocaleString()}</TableCell>
                    <TableCell>{a.role}{a.is_override ? ` (${t("statusLabels.adminOverride")})` : ""}</TableCell>
                    <TableCell>{a.action}</TableCell>
                    <TableCell>{a.reason ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-sm">{t("app.receiptsTitle")}</CardTitle></CardHeader>
        <CardContent>
          {receipts.length === 0 ? <p className="text-sm text-foreground/60">{t("app.noReceiptsYet")}</p> : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("formLabels.date")}</TableHead>
                  <TableHead>{t("formLabels.receivedQuantity")}</TableHead>
                  <TableHead>{t("formLabels.bucket")}</TableHead>
                  <TableHead>{t("formLabels.vehiclePlateNumber")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {receipts.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell><EthiopianDateDisplay value={r.received_at} language={locale} /></TableCell>
                    <TableCell>{r.received_qty_kg} kg</TableCell>
                    <TableCell>{t(r.bucket === "available" ? "statusLabels.available" : "statusLabels.restricted")}</TableCell>
                    <TableCell>{r.vehicle_plate ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          {purchase.status === "fully_approved" && canCloseDelivery && (
            <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4">
              {purchase.delivery_close_proposed_at && (
                <p className="text-sm text-foreground/70">
                  {t("app.deliveryCloseProposedNote", { role: proposedCloseByRole ?? "—" })}{" "}
                  {new Date(purchase.delivery_close_proposed_at).toLocaleString()}
                  {purchase.delivery_close_proposed_reason ? `: ${purchase.delivery_close_proposed_reason}` : ""}
                </p>
              )}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="flex flex-1 flex-col gap-1.5">
                <Label>{t("app.deliveryClosedReasonLabel")}</Label>
                <Input value={closeReason} onChange={(e) => setCloseReason(e.target.value)} />
              </div>
              {(isManagement) && (
                <Button variant="outline" onClick={handleProposeClose} disabled={isPending || !closeReason.trim()}>
                  {t("buttonsAndActions.proposeCloseDelivery")}
                </Button>
              )}
              {isMainAdmin && (
                <Button onClick={handleClose} disabled={isPending || !closeReason.trim()}>
                  {t("buttonsAndActions.closeDelivery")}
                </Button>
              )}
              </div>
            </div>
          )}
          {payable?.delivery_closed && (
            <p className="mt-3 text-sm text-foreground/60">{t("app.deliveryClosedNote")}: {purchase.delivery_closed_reason}</p>
          )}
        </CardContent>
      </Card>

      {payable && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-sm">{t("app.payablesTitle")}</CardTitle>
            {isMainAdmin && (
              <Button size="sm" onClick={() => setPaymentOpen(true)}>{t("buttonsAndActions.recordSupplierPayment")}</Button>
            )}
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3">
            <div><p className="text-xs text-foreground/60">{t("formLabels.amountOwed")}</p><p>{payable.amount_owed.toLocaleString()}</p></div>
            <div><p className="text-xs text-foreground/60">{t("formLabels.amountPaid")}</p><p>{payable.amount_paid.toLocaleString()}</p></div>
            <div><p className="text-xs text-foreground/60">{t("formLabels.balanceOwed")}</p><p>{payable.balance.toLocaleString()}</p></div>
            <div>
              <p className="text-xs text-foreground/60">{t("statusLabels.paid")}</p>
              <Badge status={PAYMENT_STATUS_META[payable.payment_status].badge as BadgeStatus}>{t(PAYMENT_STATUS_META[payable.payment_status].key)}</Badge>
            </div>
            {payable.overpaid_label && (
              <div>
                <p className="text-xs text-foreground/60">{payable.overpaid_amount.toLocaleString()}</p>
                <Badge status={OVERPAID_LABEL_META[payable.overpaid_label].badge as BadgeStatus}>
                  {t(OVERPAID_LABEL_META[payable.overpaid_label].key)}
                </Badge>
              </div>
            )}
            {payments.length > 0 && (
              <div className="sm:col-span-3">
                {payments.map((pay) => (
                  <p key={pay.id} className="text-sm text-foreground/60">
                    {formatDate(pay.paid_at, locale)} — {pay.amount.toLocaleString()} {pay.reference ? `(${pay.reference})` : ""}
                  </p>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t("buttonsAndActions.reject")}</DialogTitle></DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="reject-reason">{t("formLabels.reason")}</Label>
            <Input id="reject-reason" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectOpen(false)} disabled={isPending}>{t("buttonsAndActions.cancel")}</Button>
            <Button onClick={handleReject} disabled={isPending || !rejectReason.trim()}>{t("buttonsAndActions.reject")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={paymentOpen} onOpenChange={setPaymentOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{t("buttonsAndActions.recordSupplierPayment")}</DialogTitle></DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="payment-amount">{t("formLabels.amountPaid")}</Label>
              <Input id="payment-amount" type="number" min="0" step="0.01" value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="payment-reference">{t("formLabels.paymentReference")}</Label>
              <Input id="payment-reference" value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} />
            </div>
            {payable && <p className="text-xs text-foreground/60">{t("formLabels.balanceOwed")}: {payable.balance.toLocaleString()}</p>}
            {paymentError && <p className="text-sm text-status-error">{paymentError}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPaymentOpen(false)} disabled={isPending}>{t("buttonsAndActions.cancel")}</Button>
            <Button onClick={handleRecordPayment} disabled={isPending || !paymentAmount}>{t("buttonsAndActions.save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
