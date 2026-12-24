"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EthiopianDatePicker } from "@/components/shared/ethiopian-date-picker";
import { useToast } from "@/hooks/use-toast";
import { recordRmReceipt, recordSupplierReturn } from "@/lib/purchases/actions";
import { PURCHASE_STATUS_META } from "@/lib/purchases/status-labels";
import { checkTransactionDate } from "@/lib/shared/transaction-date";
import { getAddisTodayIsoDate } from "@/lib/i18n/format-date";
import type { Purchase, PurchaseResolution, RawMaterial, SupplierName } from "@/lib/supabase/types";

export function RecordReceiptClient({
  purchases,
  resolutions,
  materials,
  suppliers,
  receivedByPurchase,
  maxBackdateDays,
}: {
  purchases: Purchase[];
  resolutions: PurchaseResolution[];
  materials: RawMaterial[];
  suppliers: SupplierName[];
  receivedByPurchase: Record<string, number>;
  maxBackdateDays: number;
}) {
  const t = useTranslations();
  const language = useLocale();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  // Never fall back to the raw id -- id is only a UUID, meaningless to a
  // user, and distinguishable from a real name only by looking like one.
  const materialName = (id: string) => materials.find((m) => m.id === id)?.name ?? t("app.unknownRawMaterial");
  const supplierName = (id: string) => suppliers.find((s) => s.id === id)?.name ?? t("app.unknownSupplier");

  // Receipt tab state
  const [purchaseId, setPurchaseId] = useState(purchases[0]?.id ?? "");
  const [receivedQty, setReceivedQty] = useState("");
  const [receiptVehicle, setReceiptVehicle] = useState("");
  const [receiptNote, setReceiptNote] = useState("");
  const [receivedAt, setReceivedAt] = useState(getAddisTodayIsoDate());
  const [receiptBackdateReason, setReceiptBackdateReason] = useState("");
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const receiptDateOk = checkTransactionDate(new Date(receivedAt), receiptBackdateReason, { maxBackdateDays }).ok;

  const selectedPurchase = useMemo(() => purchases.find((p) => p.id === purchaseId), [purchases, purchaseId]);
  const alreadyReceived = receivedByPurchase[purchaseId] ?? 0;
  const willBeAvailable = selectedPurchase?.status === "fully_approved";

  // Return tab state
  const [resolutionId, setResolutionId] = useState(resolutions[0]?.id ?? "");
  const [returnQty, setReturnQty] = useState("");
  const [returnVehicle, setReturnVehicle] = useState("");
  const [returnNote, setReturnNote] = useState("");
  const [returnError, setReturnError] = useState<string | null>(null);

  const selectedResolution = useMemo(() => resolutions.find((r) => r.id === resolutionId), [resolutions, resolutionId]);
  const remainingReturn = selectedResolution
    ? selectedResolution.proposed_quantity_kg - selectedResolution.accepted_quantity_kg - selectedResolution.returned_qty_kg
    : 0;

  function handleSaveReceipt() {
    setReceiptError(null);
    startTransition(async () => {
      const result = await recordRmReceipt({
        purchase_id: purchaseId,
        received_qty_kg: Number(receivedQty),
        vehicle_plate: receiptVehicle || undefined,
        note: receiptNote || undefined,
        received_at: receivedAt,
        backdate_reason: receiptBackdateReason || undefined,
      });
      if ("error" in result) {
        setReceiptError(result.error);
        return;
      }
      toast({ title: t("buttonsAndActions.recordReceipt") });
      setReceivedQty("");
      setReceiptVehicle("");
      setReceiptNote("");
      setReceivedAt(getAddisTodayIsoDate());
      setReceiptBackdateReason("");
      router.refresh();
    });
  }

  function handleSaveReturn() {
    setReturnError(null);
    startTransition(async () => {
      const result = await recordSupplierReturn({
        resolution_id: resolutionId,
        returned_qty_kg: Number(returnQty),
        vehicle_plate: returnVehicle || undefined,
        note: returnNote || undefined,
      });
      if ("error" in result) {
        setReturnError(result.error);
        return;
      }
      toast({ title: t("buttonsAndActions.recordReturn") });
      setReturnQty("");
      setReturnVehicle("");
      setReturnNote("");
      router.refresh();
    });
  }

  return (
    <Tabs defaultValue="receipt">
      <TabsList>
        <TabsTrigger value="receipt">{t("app.receiptTab")}</TabsTrigger>
        <TabsTrigger value="return">{t("app.returnToSupplierTab")}</TabsTrigger>
      </TabsList>

      <TabsContent value="receipt">
        <Card>
          <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
            {purchases.length === 0 ? (
              <p className="text-sm text-foreground/60 sm:col-span-2">{t("app.noPurchasesWaitingForYou")}</p>
            ) : (
              <>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="receipt-purchase">{t("menuManagement.purchases")}</Label>
                  <select
                    id="receipt-purchase"
                    value={purchaseId}
                    onChange={(e) => setPurchaseId(e.target.value)}
                    className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
                  >
                    {purchases.map((p) => (
                      <option key={p.id} value={p.id}>
                        {materialName(p.raw_material_id)} — {supplierName(p.supplier_id)} ({p.quantity_kg} kg)
                      </option>
                    ))}
                  </select>
                </div>
                {selectedPurchase && (
                  <>
                    <div>
                      <p className="text-xs text-foreground/60">{t("formLabels.approvalStatus")}</p>
                      <p>{t(PURCHASE_STATUS_META[selectedPurchase.status].key)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-foreground/60">{t("formLabels.quantity")}</p>
                      <p>{alreadyReceived} / {selectedPurchase.quantity_kg} kg</p>
                    </div>
                  </>
                )}
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="receipt-qty">{t("formLabels.receivedQuantity")} <span aria-hidden>*</span></Label>
                  <Input id="receipt-qty" type="number" min="0" step="0.001" value={receivedQty} onChange={(e) => setReceivedQty(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="receipt-vehicle">{t("formLabels.vehiclePlateNumber")}</Label>
                  <Input id="receipt-vehicle" value={receiptVehicle} onChange={(e) => setReceiptVehicle(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="receipt-date">{t("formLabels.date")}</Label>
                  <EthiopianDatePicker
                    id="receipt-date"
                    value={receivedAt}
                    onChange={setReceivedAt}
                    language={language}
                    mode="backdate"
                    maxBackdateDays={maxBackdateDays}
                    reason={receiptBackdateReason}
                    onReasonChange={setReceiptBackdateReason}
                  />
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="receipt-note">{t("formLabels.notes")}</Label>
                  <Input id="receipt-note" value={receiptNote} onChange={(e) => setReceiptNote(e.target.value)} />
                </div>
                <p className="text-sm text-foreground/60 sm:col-span-2">
                  {willBeAvailable
                    ? `${t("statusLabels.available")}`
                    : `${t("statusLabels.restricted")} — ${t("statusLabels.waitingForUser5")}`}
                </p>
                {receiptError && <p className="text-sm text-status-error sm:col-span-2">{receiptError}</p>}
                <Button
                  onClick={handleSaveReceipt}
                  disabled={isPending || !receivedQty || !receiptDateOk}
                  className="sm:col-span-2 sm:w-fit"
                >
                  {t("buttonsAndActions.recordReceipt")}
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="return">
        <Card>
          <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
            {resolutions.length === 0 ? (
              <p className="text-sm text-foreground/60 sm:col-span-2">{t("app.noApprovedResolutionYet")}</p>
            ) : (
              <>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="return-resolution">{t("app.chooseApprovedResolution")}</Label>
                  <select
                    id="return-resolution"
                    value={resolutionId}
                    onChange={(e) => setResolutionId(e.target.value)}
                    className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
                  >
                    {resolutions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.resolution_type} — {(r.proposed_quantity_kg - r.accepted_quantity_kg - r.returned_qty_kg).toFixed(1)} kg left
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <p className="text-xs text-foreground/60">{t("formLabels.quantity")}</p>
                  <p>{remainingReturn} kg</p>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="return-qty">{t("formLabels.receivedQuantity")} <span aria-hidden>*</span></Label>
                  <Input id="return-qty" type="number" min="0" step="0.001" value={returnQty} onChange={(e) => setReturnQty(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="return-vehicle">{t("formLabels.vehiclePlateNumber")}</Label>
                  <Input id="return-vehicle" value={returnVehicle} onChange={(e) => setReturnVehicle(e.target.value)} />
                </div>
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="return-note">{t("formLabels.notes")}</Label>
                  <Input id="return-note" value={returnNote} onChange={(e) => setReturnNote(e.target.value)} />
                </div>
                {returnError && <p className="text-sm text-status-error sm:col-span-2">{returnError}</p>}
                <Button onClick={handleSaveReturn} disabled={isPending || !returnQty} className="sm:col-span-2 sm:w-fit">
                  {t("buttonsAndActions.recordReturn")}
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}
