"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FgQuantityBagsInput } from "@/components/shared/fg-quantity-bags-input";
import { EthiopianDatePicker } from "@/components/shared/ethiopian-date-picker";
import { useToast } from "@/hooks/use-toast";
import { saveSale } from "@/lib/sales/actions";
import { findMatchingOpenOrder, fulfillCustomerOrder } from "@/lib/customer-orders/actions";
import { getCurrentActivePrices } from "@/lib/prices/actions";
import { resolveActivePrice } from "@/lib/prices/resolve-price";
import { formatQuantityNumber, isWholeBags } from "@/lib/units/quantity";
import { checkTransactionDate } from "@/lib/shared/transaction-date";
import { getAddisTodayIsoDate } from "@/lib/i18n/format-date";
import type { Customer, Product, FgStockSummary, ActivePrice } from "@/lib/supabase/types";

type Line = { id: string; product_id: string; bags: number | null };
type PriceChange = { lineId: string; productName: string; oldPrice: number; newPrice: number; newTotal: number };

/** S-02: multi-line sale. The price is resolved and copied server-side
 * (Q6) -- it is never computed or sent from the client; the live price/
 * totals shown while typing (docs/proposals/seller-price-list.md) are a
 * preview only, using the exact same (product, customer) fallback order
 * as save_sale itself (lib/prices/resolve-price.ts). Q7: the transport
 * fee, if any, is recorded separately and never joins the sale total.
 * Q8: a bank transfer needs a reference. */
export function NewSaleClient({
  customers,
  products,
  stock,
  activePrices: initialActivePrices,
  maxBackdateDays,
}: {
  customers: Customer[];
  products: Product[];
  stock: FgStockSummary[];
  activePrices: ActivePrice[];
  maxBackdateDays: number;
}) {
  const t = useTranslations();
  const language = useLocale();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [customerId, setCustomerId] = useState(customers[0]?.id ?? "");
  const [govReceiptNo, setGovReceiptNo] = useState("");
  const [saleDate, setSaleDate] = useState(getAddisTodayIsoDate());
  const [backdateReason, setBackdateReason] = useState("");
  const [lines, setLines] = useState<Line[]>(() => [{ id: crypto.randomUUID(), product_id: products[0]?.id ?? "", bags: null }]);
  const [paymentType, setPaymentType] = useState<"cash" | "partial" | "credit">("cash");
  const [amountReceived, setAmountReceived] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "bank_transfer">("cash");
  const [paymentReference, setPaymentReference] = useState("");

  const [hasDelivery, setHasDelivery] = useState(false);
  const [destination, setDestination] = useState("");
  const [deliveryVehicle, setDeliveryVehicle] = useState("");
  const [driverName, setDriverName] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [driverPaidBy, setDriverPaidBy] = useState<"company" | "customer_direct">("company");
  const [directPaymentNote, setDirectPaymentNote] = useState("");
  const [transportFeeAmount, setTransportFeeAmount] = useState("");
  const [transportFeeMethod, setTransportFeeMethod] = useState<"cash" | "bank_transfer">("cash");
  const [transportFeeReference, setTransportFeeReference] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [matchedOrder, setMatchedOrder] = useState<{ id: string; saleId: string } | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [activePrices, setActivePrices] = useState<ActivePrice[]>(initialActivePrices);
  const [priceChanges, setPriceChanges] = useState<PriceChange[]>([]);

  const stockByProduct = new Map(stock.map((s) => [s.product_id, s.seller_warehouse_bags]));
  const productById = new Map(products.map((p) => [p.id, p]));

  function linePrice(line: Line) {
    return resolveActivePrice(line.product_id, customerId || null, activePrices);
  }
  function lineTotal(line: Line) {
    const price = linePrice(line);
    return price && line.bags !== null ? Number(price.price_per_bag) * line.bags : null;
  }
  const grandTotal = lines.reduce((sum, l) => sum + (lineTotal(l) ?? 0), 0);

  function updateLine(i: number, patch: Partial<Line>) {
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }
  function addLine() {
    setLines((prev) => [...prev, { id: crypto.randomUUID(), product_id: products[0]?.id ?? "", bags: null }]);
  }
  function removeLine(i: number) {
    setLines((prev) => prev.filter((_, idx) => idx !== i));
  }

  function partialBagLines() {
    return lines.filter((l) => l.bags !== null && !isWholeBags(l.bags));
  }

  function handleSubmit() {
    if (!canSubmit) return;
    startTransition(async () => {
      const fresh = await getCurrentActivePrices();
      const changes: PriceChange[] = [];
      for (const l of lines) {
        const oldPrice = resolveActivePrice(l.product_id, customerId || null, activePrices);
        const newPrice = resolveActivePrice(l.product_id, customerId || null, fresh);
        if ((oldPrice?.price_per_bag ?? null) !== (newPrice?.price_per_bag ?? null)) {
          changes.push({
            lineId: l.id,
            productName: productById.get(l.product_id)?.name ?? "—",
            oldPrice: Number(oldPrice?.price_per_bag ?? 0),
            newPrice: Number(newPrice?.price_per_bag ?? 0),
            newTotal: newPrice && l.bags !== null ? Number(newPrice.price_per_bag) * l.bags : 0,
          });
        }
      }
      setActivePrices(fresh);
      setPriceChanges(changes);
      if (changes.length > 0 || partialBagLines().length > 0) {
        setShowConfirm(true);
        return;
      }
      doSubmit();
    });
  }

  function doSubmit() {
    setError(null);
    startTransition(async () => {
      const result = await saveSale({
        customer_id: customerId,
        gov_receipt_no: govReceiptNo,
        lines: lines.map((l) => ({ product_id: l.product_id, bags: l.bags as number })),
        payment_type: paymentType,
        amount_received: paymentType === "partial" ? Number(amountReceived) : null,
        payment_method: paymentType === "credit" ? null : paymentMethod,
        payment_reference: paymentType === "credit" ? null : paymentReference || null,
        has_delivery: hasDelivery,
        delivery_destination: destination || null,
        delivery_vehicle_plate: deliveryVehicle || null,
        delivery_driver_name: driverName || null,
        delivery_driver_phone: driverPhone || null,
        driver_paid_by: hasDelivery ? driverPaidBy : null,
        direct_payment_note: driverPaidBy === "customer_direct" ? directPaymentNote || null : null,
        transport_fee_amount: hasDelivery && driverPaidBy === "company" && transportFeeAmount ? Number(transportFeeAmount) : null,
        transport_fee_method: hasDelivery && driverPaidBy === "company" && transportFeeAmount ? transportFeeMethod : null,
        transport_fee_reference: hasDelivery && driverPaidBy === "company" && transportFeeAmount ? transportFeeReference || null : null,
        sale_date: saleDate,
        backdate_reason: backdateReason || undefined,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("menuSeller.newSale") });

      // Phase 4.2 item 3, option C: never link automatically -- ask.
      const match = await findMatchingOpenOrder(customerId, lines.map((l) => l.product_id));
      if (match) {
        setMatchedOrder({ id: match.id, saleId: result.id });
      } else {
        router.push(`/sales/${result.id}`);
      }
    });
  }

  function handleFulfillDecision(link: boolean) {
    if (!matchedOrder) return;
    startTransition(async () => {
      if (link) {
        await fulfillCustomerOrder(matchedOrder.id, matchedOrder.saleId);
      }
      const saleId = matchedOrder.saleId;
      setMatchedOrder(null);
      router.push(`/sales/${saleId}`);
    });
  }

  const dateOk = checkTransactionDate(new Date(saleDate), backdateReason, { maxBackdateDays }).ok;

  const canSubmit =
    customerId &&
    !!govReceiptNo.trim() &&
    lines.every((l) => l.product_id && l.bags !== null && l.bags > 0) &&
    (paymentType === "credit" || !!paymentMethod) &&
    (paymentMethod !== "bank_transfer" || paymentType === "credit" || !!paymentReference) &&
    (paymentType !== "partial" || Number(amountReceived) > 0) &&
    dateOk;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("menuSeller.newSale")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sale-customer">{t("menuSeller.customers")} <span aria-hidden>*</span></Label>
          <select
            id="sale-customer"
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
          >
            {customers.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sale-gov-receipt">{t("formLabels.govReceiptNo")} <span aria-hidden>*</span></Label>
          <Input id="sale-gov-receipt" value={govReceiptNo} onChange={(e) => setGovReceiptNo(e.target.value)} />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sale-date">{t("formLabels.date")}</Label>
          <EthiopianDatePicker
            id="sale-date"
            value={saleDate}
            onChange={setSaleDate}
            language={language}
            mode="backdate"
            maxBackdateDays={maxBackdateDays}
            reason={backdateReason}
            onReasonChange={setBackdateReason}
          />
        </div>

        <div className="flex flex-col gap-3">
          {lines.map((line, i) => {
            const price = linePrice(line);
            const packKg = productById.get(line.product_id)?.pack_kg ?? 50;
            const total = lineTotal(line);
            return (
              <div key={line.id} className="flex flex-col gap-1">
                <div className="flex flex-wrap items-end gap-2">
                  <div className="flex flex-col gap-1.5">
                    <Label>{t("formLabels.product")}</Label>
                    <select
                      value={line.product_id}
                      onChange={(e) => updateLine(i, { product_id: e.target.value })}
                      className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>
                  <FgQuantityBagsInput
                    idPrefix={`sale-line-${i}`}
                    label={`${t("formLabels.bags")} (${t("app.locationSellerWarehouse")}: ${stockByProduct.get(line.product_id) ?? 0})`}
                    packKg={packKg}
                    minKg={1}
                    onBagsChange={(bags) => updateLine(i, { bags })}
                  />
                  {lines.length > 1 && (
                    <Button variant="outline" size="sm" onClick={() => removeLine(i)}>
                      {t("buttonsAndActions.remove")}
                    </Button>
                  )}
                </div>
                <p className="text-xs text-foreground/60">
                  {price
                    ? t("app.linePriceLabel", {
                        pricePerBag: Number(price.price_per_bag).toLocaleString(),
                        pricePerKg: (Number(price.price_per_bag) / packKg).toLocaleString(undefined, { maximumFractionDigits: 2 }),
                      })
                    : t("app.noActivePriceLabel")}
                  {total !== null && ` · ${t("app.lineTotalLabel", { total: total.toLocaleString() })}`}
                </p>
              </div>
            );
          })}
          <Button variant="outline" size="sm" onClick={addLine} className="self-start">
            {t("buttonsAndActions.add")}
          </Button>
          <p className="text-sm font-medium">{t("app.grandTotalLabel", { total: grandTotal.toLocaleString() })}</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sale-payment-type">{t("app.paymentTypeLabel")}</Label>
            <select
              id="sale-payment-type"
              value={paymentType}
              onChange={(e) => setPaymentType(e.target.value as "cash" | "partial" | "credit")}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              <option value="cash">{t("app.paymentTypeCash")}</option>
              <option value="partial">{t("app.paymentTypePartial")}</option>
              <option value="credit">{t("app.paymentTypeCredit")}</option>
            </select>
          </div>
          {paymentType === "partial" && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sale-amount-received">{t("app.amountReceivedLabel")} <span aria-hidden>*</span></Label>
              <Input id="sale-amount-received" type="number" min="0" step="0.01" value={amountReceived} onChange={(e) => setAmountReceived(e.target.value)} />
            </div>
          )}
          {paymentType !== "credit" && (
            <>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="sale-payment-method">{t("formLabels.paymentMethod")}</Label>
                <select
                  id="sale-payment-method"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as "cash" | "bank_transfer")}
                  className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
                >
                  <option value="cash">{t("app.paymentMethodCash")}</option>
                  <option value="bank_transfer">{t("app.paymentMethodBankTransfer")}</option>
                </select>
              </div>
              {paymentMethod === "bank_transfer" && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="sale-payment-reference">{t("formLabels.reference")} <span aria-hidden>*</span></Label>
                  <Input id="sale-payment-reference" value={paymentReference} onChange={(e) => setPaymentReference(e.target.value)} />
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex flex-col gap-3 border-t border-border pt-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={hasDelivery} onChange={(e) => setHasDelivery(e.target.checked)} />
            {t("app.hasDeliveryLabel")}
          </label>

          {hasDelivery && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="delivery-destination">{t("app.destinationLabel")}</Label>
                <Input id="delivery-destination" value={destination} onChange={(e) => setDestination(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="delivery-vehicle">{t("formLabels.vehiclePlateNumber")}</Label>
                <Input id="delivery-vehicle" value={deliveryVehicle} onChange={(e) => setDeliveryVehicle(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="delivery-driver-name">{t("app.driverNameLabel")}</Label>
                <Input id="delivery-driver-name" value={driverName} onChange={(e) => setDriverName(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="delivery-driver-phone">{t("app.driverPhoneLabel")}</Label>
                <Input id="delivery-driver-phone" value={driverPhone} onChange={(e) => setDriverPhone(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="driver-paid-by">{t("app.driverPaidByLabel")}</Label>
                <select
                  id="driver-paid-by"
                  value={driverPaidBy}
                  onChange={(e) => setDriverPaidBy(e.target.value as "company" | "customer_direct")}
                  className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
                >
                  <option value="company">{t("app.driverPaidByCompany")}</option>
                  <option value="customer_direct">{t("app.driverPaidByCustomerDirect")}</option>
                </select>
              </div>

              {driverPaidBy === "company" ? (
                <>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="transport-fee-amount">{t("menuSeller.transportFee")}</Label>
                    <Input id="transport-fee-amount" type="number" min="0" step="0.01" value={transportFeeAmount} onChange={(e) => setTransportFeeAmount(e.target.value)} />
                  </div>
                  {transportFeeAmount && (
                    <>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="transport-fee-method">{t("formLabels.paymentMethod")}</Label>
                        <select
                          id="transport-fee-method"
                          value={transportFeeMethod}
                          onChange={(e) => setTransportFeeMethod(e.target.value as "cash" | "bank_transfer")}
                          className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
                        >
                          <option value="cash">{t("app.paymentMethodCash")}</option>
                          <option value="bank_transfer">{t("app.paymentMethodBankTransfer")}</option>
                        </select>
                      </div>
                      {transportFeeMethod === "bank_transfer" && (
                        <div className="flex flex-col gap-1.5">
                          <Label htmlFor="transport-fee-reference">{t("formLabels.reference")} <span aria-hidden>*</span></Label>
                          <Input id="transport-fee-reference" value={transportFeeReference} onChange={(e) => setTransportFeeReference(e.target.value)} />
                        </div>
                      )}
                    </>
                  )}
                </>
              ) : (
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="direct-payment-note">{t("app.directPaymentNoteLabel")}</Label>
                  <Input id="direct-payment-note" value={directPaymentNote} onChange={(e) => setDirectPaymentNote(e.target.value)} />
                </div>
              )}
            </div>
          )}
        </div>

        {error && <p className="text-sm text-status-error">{error}</p>}

        <Button onClick={handleSubmit} disabled={isPending || !canSubmit} className="self-start">
          {t("buttonsAndActions.submit")}
        </Button>
      </CardContent>

      <Dialog open={showConfirm} onOpenChange={setShowConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("app.confirmBeforeSubmitTitle")}</DialogTitle>
            <DialogDescription asChild>
              <div className="flex flex-col gap-1">
                {priceChanges.map((c) => (
                  <p key={c.lineId}>
                    {t("app.priceChangedLineLabel", {
                      product: c.productName,
                      newPrice: c.newPrice.toLocaleString(),
                      oldPrice: c.oldPrice.toLocaleString(),
                      total: c.newTotal.toLocaleString(),
                    })}
                  </p>
                ))}
                {partialBagLines().map((l) => {
                  const packKg = products.find((p) => p.id === l.product_id)?.pack_kg ?? 50;
                  const kg = (l.bags as number) * packKg;
                  return (
                    <p key={l.id}>
                      {t("app.partialBagConfirmLabel", { kg: formatQuantityNumber(kg), bags: formatQuantityNumber(l.bags as number) })}
                    </p>
                  );
                })}
              </div>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowConfirm(false)} disabled={isPending}>
              {t("buttonsAndActions.cancel")}
            </Button>
            <Button onClick={() => { setShowConfirm(false); doSubmit(); }} disabled={isPending}>
              {t("buttonsAndActions.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={matchedOrder !== null} onOpenChange={(open) => { if (!open) handleFulfillDecision(false); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("app.fulfillOrderPromptTitle")}</DialogTitle>
            <DialogDescription>{t("app.fulfillOrderPromptBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => handleFulfillDecision(false)} disabled={isPending}>
              {t("buttonsAndActions.no")}
            </Button>
            <Button onClick={() => handleFulfillDecision(true)} disabled={isPending}>
              {t("buttonsAndActions.yes")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
