"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FgQuantityBagsInput } from "@/components/shared/fg-quantity-bags-input";
import { useToast } from "@/hooks/use-toast";
import { recordRawMaterialOpeningStock, recordFinishedGoodOpeningStock } from "@/lib/stock/actions";
import type { RawMaterial, Product, RmBucket, FgLocation } from "@/lib/supabase/types";

const RM_BUCKETS: RmBucket[] = ["available", "restricted"];
// in_transit and under_investigation are transient operational states
// with no sensible "opening" balance before go-live -- not offered here.
const FG_LOCATIONS: FgLocation[] = ["production_area", "seller_warehouse", "held_not_available"];
const FG_LOCATION_KEY: Record<FgLocation, string> = {
  production_area: "app.locationProductionArea",
  in_transit: "app.locationInTransit",
  seller_warehouse: "app.locationSellerWarehouse",
  under_investigation: "app.locationUnderInvestigation",
  held_not_available: "app.locationHeldNotAvailable",
};

export function OpeningStockClient({
  materials,
  products,
  recordedRmKeys,
  recordedFgKeys,
}: {
  materials: RawMaterial[];
  products: Product[];
  recordedRmKeys: string[];
  recordedFgKeys: string[];
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [rmRecorded, setRmRecorded] = useState(new Set(recordedRmKeys));
  const [fgRecorded, setFgRecorded] = useState(new Set(recordedFgKeys));

  const [rmMaterialId, setRmMaterialId] = useState(materials[0]?.id ?? "");
  const [rmBucket, setRmBucket] = useState<RmBucket>("available");
  const [rmQuantity, setRmQuantity] = useState("");
  const [rmUnitCost, setRmUnitCost] = useState("");
  const [rmNote, setRmNote] = useState("");
  const [rmError, setRmError] = useState<string | null>(null);

  const [fgProductId, setFgProductId] = useState(products[0]?.id ?? "");
  const [fgLocation, setFgLocation] = useState<FgLocation>("production_area");
  const [fgQuantity, setFgQuantity] = useState<number | null>(null);
  const [fgUnitCost, setFgUnitCost] = useState("");
  const [fgNote, setFgNote] = useState("");
  const [fgError, setFgError] = useState<string | null>(null);

  const FG_SELLABLE_LOCATIONS: FgLocation[] = ["production_area", "seller_warehouse"];

  const rmKey = `${rmMaterialId}:${rmBucket}`;
  const rmAlreadyRecorded = rmRecorded.has(rmKey);
  const fgKey = `${fgProductId}:${fgLocation}`;
  const fgAlreadyRecorded = fgRecorded.has(fgKey);

  function handleRecordRm() {
    setRmError(null);
    if (!rmNote.trim()) {
      setRmError(t("app.openingStockReasonRequired"));
      return;
    }
    if (rmBucket === "available" && Number(rmQuantity) > 0 && !rmUnitCost) {
      setRmError(t("app.openingStockUnitCostRequired"));
      return;
    }
    startTransition(async () => {
      const result = await recordRawMaterialOpeningStock(
        rmMaterialId,
        rmBucket,
        Number(rmQuantity),
        rmNote,
        rmUnitCost ? Number(rmUnitCost) : null,
      );
      if ("error" in result) {
        setRmError(result.error);
        return;
      }
      setRmRecorded((prev) => new Set(prev).add(rmKey));
      setRmQuantity("");
      setRmUnitCost("");
      setRmNote("");
      toast({ title: t("menuMainManagement.openingStock") });
      router.refresh();
    });
  }

  function handleRecordFg() {
    setFgError(null);
    if (!fgNote.trim()) {
      setFgError(t("app.openingStockReasonRequired"));
      return;
    }
    if (fgQuantity === null) return;
    if (FG_SELLABLE_LOCATIONS.includes(fgLocation) && fgQuantity > 0 && !fgUnitCost) {
      setFgError(t("app.openingStockUnitCostRequired"));
      return;
    }
    startTransition(async () => {
      const result = await recordFinishedGoodOpeningStock(
        fgProductId,
        fgLocation,
        fgQuantity,
        fgNote,
        fgUnitCost ? Number(fgUnitCost) : null,
      );
      if ("error" in result) {
        setFgError(result.error);
        return;
      }
      setFgRecorded((prev) => new Set(prev).add(fgKey));
      setFgQuantity(null);
      setFgUnitCost("");
      setFgNote("");
      toast({ title: t("menuMainManagement.openingStock") });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-foreground/60">{t("app.openingStockOnceOnlyNote")}</p>

      <Card>
        <CardHeader>
          <CardTitle>{t("app.openingStockRawMaterialTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rm-material">{t("formLabels.rawMaterial")} <span aria-hidden>*</span></Label>
            <select
              id="rm-material"
              value={rmMaterialId}
              onChange={(e) => setRmMaterialId(e.target.value)}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              {materials.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rm-bucket">{t("formLabels.bucket")} <span aria-hidden>*</span></Label>
            <select
              id="rm-bucket"
              value={rmBucket}
              onChange={(e) => setRmBucket(e.target.value as RmBucket)}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              {RM_BUCKETS.map((b) => (
                <option key={b} value={b}>{t(`statusLabels.${b}`)}</option>
              ))}
            </select>
          </div>

          {rmAlreadyRecorded ? (
            <div className="sm:col-span-2">
              <Badge status="neutral">{t("app.openingStockAlreadyRecorded")}</Badge>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="rm-quantity">{t("formLabels.quantity")} (kg) <span aria-hidden>*</span></Label>
                <Input id="rm-quantity" type="number" min="0" step="0.001" value={rmQuantity} onChange={(e) => setRmQuantity(e.target.value)} />
              </div>
              {rmBucket === "available" && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="rm-unit-cost">{t("app.openingStockUnitCostLabel")} <span aria-hidden>*</span></Label>
                  <Input id="rm-unit-cost" type="number" min="0" step="0.0001" value={rmUnitCost} onChange={(e) => setRmUnitCost(e.target.value)} />
                </div>
              )}
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="rm-note">{t("formLabels.reason")} <span aria-hidden>*</span></Label>
                <Input id="rm-note" value={rmNote} onChange={(e) => setRmNote(e.target.value)} />
              </div>
              {rmError && <p className="text-sm text-destructive sm:col-span-2">{rmError}</p>}
              <div className="sm:col-span-2">
                <Button onClick={handleRecordRm} disabled={isPending || !rmQuantity}>
                  {t("buttonsAndActions.submit")}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("app.openingStockFinishedGoodTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="fg-product">{t("formLabels.product")} <span aria-hidden>*</span></Label>
            <select
              id="fg-product"
              value={fgProductId}
              onChange={(e) => setFgProductId(e.target.value)}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="fg-location">{t("formLabels.location")} <span aria-hidden>*</span></Label>
            <select
              id="fg-location"
              value={fgLocation}
              onChange={(e) => setFgLocation(e.target.value as FgLocation)}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              {FG_LOCATIONS.map((loc) => (
                <option key={loc} value={loc}>{t(FG_LOCATION_KEY[loc])}</option>
              ))}
            </select>
          </div>

          {fgAlreadyRecorded ? (
            <div className="sm:col-span-2">
              <Badge status="neutral">{t("app.openingStockAlreadyRecorded")}</Badge>
            </div>
          ) : (
            <>
              <FgQuantityBagsInput
                idPrefix="fg-quantity"
                quantityId="fg-quantity"
                label={t("formLabels.bags")}
                packKg={products.find((p) => p.id === fgProductId)?.pack_kg ?? 50}
                allowFractionalBags={true}
                onBagsChange={setFgQuantity}
              />
              {FG_SELLABLE_LOCATIONS.includes(fgLocation) && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="fg-unit-cost">{t("app.openingStockUnitCostLabel")} <span aria-hidden>*</span></Label>
                  <Input id="fg-unit-cost" type="number" min="0" step="0.0001" value={fgUnitCost} onChange={(e) => setFgUnitCost(e.target.value)} />
                </div>
              )}
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="fg-note">{t("formLabels.reason")} <span aria-hidden>*</span></Label>
                <Input id="fg-note" value={fgNote} onChange={(e) => setFgNote(e.target.value)} />
              </div>
              {fgError && <p className="text-sm text-destructive sm:col-span-2">{fgError}</p>}
              <div className="sm:col-span-2">
                <Button onClick={handleRecordFg} disabled={isPending || fgQuantity === null}>
                  {t("buttonsAndActions.submit")}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
