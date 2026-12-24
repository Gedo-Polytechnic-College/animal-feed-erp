"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmationDialog } from "@/components/states/confirmation-dialog";
import { EthiopianDatePicker } from "@/components/shared/ethiopian-date-picker";
import { useToast } from "@/hooks/use-toast";
import { saveDraftPurchase, submitPurchase } from "@/lib/purchases/actions";
import { checkTransactionDate } from "@/lib/shared/transaction-date";
import { getAddisTodayIsoDate } from "@/lib/i18n/format-date";
import type { Purchase, RawMaterial, Supplier, UserRole } from "@/lib/supabase/types";

/** M-03: all purchase fields; Save draft, or Submit and approve (M-06 confirmation).
 * Phase 4.2 item 1: a Main Admin's own purchase is now approved
 * automatically on submit -- the confirmation no longer claims nobody
 * may approve their own purchase when the viewer is Main Admin. */
export function PurchaseForm({
  materials,
  suppliers,
  purchase,
  correctedFromPurchaseId,
  correctedFromLabel,
  viewerRole,
  maxBackdateDays,
}: {
  materials: RawMaterial[];
  suppliers: Supplier[];
  purchase?: Purchase;
  correctedFromPurchaseId?: string;
  correctedFromLabel?: string | null;
  viewerRole: UserRole;
  maxBackdateDays: number;
}) {
  const t = useTranslations();
  const language = useLocale();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [rawMaterialId, setRawMaterialId] = useState(purchase?.raw_material_id ?? materials[0]?.id ?? "");
  const [supplierId, setSupplierId] = useState(purchase?.supplier_id ?? suppliers[0]?.id ?? "");
  const [quantityKg, setQuantityKg] = useState(purchase?.quantity_kg?.toString() ?? "");
  const [unitPrice, setUnitPrice] = useState(purchase?.unit_price?.toString() ?? "");
  const [location, setLocation] = useState(purchase?.purchase_location ?? "");
  const [date, setDate] = useState(purchase?.purchase_date ?? getAddisTodayIsoDate());
  const [backdateReason, setBackdateReason] = useState("");
  const [vehiclePlate, setVehiclePlate] = useState(purchase?.vehicle_plate ?? "");
  const [transportFee, setTransportFee] = useState(purchase?.transport_fee?.toString() ?? "");
  const [transportFeePayee, setTransportFeePayee] = useState(purchase?.transport_fee_payee ?? "");
  const [note, setNote] = useState(purchase?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const total = (Number(quantityKg) || 0) * (Number(unitPrice) || 0);

  function buildInput() {
    return {
      raw_material_id: rawMaterialId,
      supplier_id: supplierId,
      quantity_kg: Number(quantityKg),
      unit_price: Number(unitPrice),
      purchase_location: location || undefined,
      purchase_date: date,
      vehicle_plate: vehiclePlate || undefined,
      transport_fee: transportFee ? Number(transportFee) : undefined,
      transport_fee_payee: transportFeePayee || undefined,
      note: note || undefined,
      backdate_reason: backdateReason || undefined,
    };
  }

  const dateOk = checkTransactionDate(new Date(date), backdateReason, { maxBackdateDays }).ok;

  async function doSaveDraft(): Promise<string | null> {
    const result = await saveDraftPurchase(buildInput(), purchase?.id, correctedFromPurchaseId);
    if ("error" in result) {
      setError(result.error);
      return null;
    }
    return result.id;
  }

  function handleSaveDraft() {
    setError(null);
    startTransition(async () => {
      const id = await doSaveDraft();
      if (!id) return;
      toast({ title: t("buttonsAndActions.saveDraft") });
      router.push("/purchases/mine");
    });
  }

  function handleSubmitAndApprove() {
    setConfirmOpen(true);
  }

  function handleConfirmSubmit() {
    setError(null);
    startTransition(async () => {
      const id = await doSaveDraft();
      if (!id) return;
      const result = await submitPurchase(id);
      if ("error" in result) {
        setError(result.error);
        setConfirmOpen(false);
        return;
      }
      setConfirmOpen(false);
      toast({ title: t("buttonsAndActions.submitAndApprove") });
      router.push(`/purchases/${id}`);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("menuManagement.createRawMaterialPurchase")}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        {correctedFromLabel && (
          <p className="text-sm text-foreground/60 sm:col-span-2">
            {t("app.correctedCopyOfLabel")}: {correctedFromLabel}
          </p>
        )}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="purchase-material">{t("formLabels.rawMaterial")} <span aria-hidden>*</span></Label>
          <select
            id="purchase-material"
            value={rawMaterialId}
            onChange={(e) => setRawMaterialId(e.target.value)}
            className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
          >
            {materials.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="purchase-supplier">{t("formLabels.supplier")} <span aria-hidden>*</span></Label>
          <select
            id="purchase-supplier"
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
            className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
          >
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="purchase-qty">{t("formLabels.quantity")} (kg) <span aria-hidden>*</span></Label>
          <Input id="purchase-qty" type="number" min="0" step="0.001" value={quantityKg} onChange={(e) => setQuantityKg(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="purchase-price">{t("formLabels.unitPrice")} <span aria-hidden>*</span></Label>
          <Input id="purchase-price" type="number" min="0" step="0.01" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>{t("formLabels.totalPrice")}</Label>
          <p className="flex h-10 items-center px-3 text-sm font-medium">{total.toLocaleString()}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="purchase-date">{t("formLabels.date")}</Label>
          <EthiopianDatePicker
            id="purchase-date"
            value={date}
            onChange={setDate}
            language={language}
            mode="backdate"
            maxBackdateDays={maxBackdateDays}
            reason={backdateReason}
            onReasonChange={setBackdateReason}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="purchase-location">{t("formLabels.purchaseLocation")}</Label>
          <Input id="purchase-location" value={location} onChange={(e) => setLocation(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="purchase-vehicle">{t("formLabels.vehiclePlateNumber")}</Label>
          <Input id="purchase-vehicle" value={vehiclePlate} onChange={(e) => setVehiclePlate(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="purchase-transport-fee">{t("menuSeller.transportFee")}</Label>
          <Input id="purchase-transport-fee" type="number" min="0" step="0.01" value={transportFee} onChange={(e) => setTransportFee(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="purchase-transport-payee">{t("formLabels.paidTo")}</Label>
          <Input id="purchase-transport-payee" value={transportFeePayee} onChange={(e) => setTransportFeePayee(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor="purchase-note">{t("formLabels.notes")}</Label>
          <Input id="purchase-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>

        <p className="text-sm text-foreground/60 sm:col-span-2">{t("app.paymentRecordedByMainManagement")}</p>

        {error && <p className="text-sm text-status-error sm:col-span-2">{error}</p>}

        <div className="flex gap-2 sm:col-span-2">
          <Button
            variant="outline"
            onClick={handleSaveDraft}
            disabled={isPending || !rawMaterialId || !supplierId || !quantityKg || !unitPrice || !dateOk}
          >
            {t("buttonsAndActions.saveDraft")}
          </Button>
          <Button
            onClick={handleSubmitAndApprove}
            disabled={isPending || !rawMaterialId || !supplierId || !quantityKg || !unitPrice || !dateOk}
          >
            {t("buttonsAndActions.submitAndApprove")}
          </Button>
        </div>
      </CardContent>

      <ConfirmationDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("menuManagement.submitAndApprovePurchase")}
        description={viewerRole === "main_admin" ? t("app.mainAdminAutoApprovedNote") : t("app.selfApprovalBlockedNote")}
        confirmLabel={t("buttonsAndActions.submitAndApprove")}
        cancelLabel={t("buttonsAndActions.cancel")}
        onConfirm={handleConfirmSubmit}
        confirming={isPending}
      />
    </Card>
  );
}
