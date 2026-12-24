"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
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
import { createCustomerOrder } from "@/lib/customer-orders/actions";
import { getCurrentActivePrices } from "@/lib/prices/actions";
import { resolveActivePrice } from "@/lib/prices/resolve-price";
import { formatQuantityNumber, isWholeBags } from "@/lib/units/quantity";
import type { Customer, Product, ActivePrice } from "@/lib/supabase/types";

export function NewOrderClient({
  customers,
  products,
  activePrices: initialActivePrices,
}: {
  customers: Customer[];
  products: Product[];
  activePrices: ActivePrice[];
}) {
  const t = useTranslations();
  const language = useLocale();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [customerId, setCustomerId] = useState(customers[0]?.id ?? "");
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [bags, setBags] = useState<number | null>(null);
  const [neededBy, setNeededBy] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [activePrices, setActivePrices] = useState<ActivePrice[]>(initialActivePrices);
  const [priceChange, setPriceChange] = useState<{ oldPrice: number; newPrice: number; newTotal: number } | null>(null);

  const packKg = products.find((p) => p.id === productId)?.pack_kg ?? 50;
  const price = resolveActivePrice(productId, customerId || null, activePrices);
  const total = price && bags !== null ? Number(price.price_per_bag) * bags : null;

  function handleSubmit() {
    if (bags === null) return;
    startTransition(async () => {
      const fresh = await getCurrentActivePrices();
      const oldPrice = resolveActivePrice(productId, customerId || null, activePrices);
      const newPrice = resolveActivePrice(productId, customerId || null, fresh);
      const changed = (oldPrice?.price_per_bag ?? null) !== (newPrice?.price_per_bag ?? null);
      setActivePrices(fresh);
      setPriceChange(
        changed
          ? {
              oldPrice: Number(oldPrice?.price_per_bag ?? 0),
              newPrice: Number(newPrice?.price_per_bag ?? 0),
              newTotal: newPrice ? Number(newPrice.price_per_bag) * bags : 0,
            }
          : null,
      );
      if (changed || !isWholeBags(bags)) {
        setShowConfirm(true);
        return;
      }
      doSubmit();
    });
  }

  function doSubmit() {
    if (bags === null) return;
    setError(null);
    startTransition(async () => {
      const result = await createCustomerOrder({
        customer_id: customerId,
        product_id: productId,
        bags,
        needed_by_date: neededBy || null,
        note: note || null,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("menuSeller.newOrder") });
      router.push("/orders");
    });
  }

  return (
    <Card>
      <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="order-customer">{t("menuSeller.customers")} <span aria-hidden>*</span></Label>
          <select
            id="order-customer"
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
          <Label htmlFor="order-product">{t("formLabels.product")} <span aria-hidden>*</span></Label>
          <select
            id="order-product"
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <FgQuantityBagsInput
            idPrefix="order"
            quantityId="order-bags"
            label={t("formLabels.bags")}
            packKg={packKg}
            minKg={1}
            onBagsChange={setBags}
          />
          <p className="text-xs text-foreground/60">
            {price
              ? t("app.linePriceLabel", {
                  pricePerBag: Number(price.price_per_bag).toLocaleString(),
                  pricePerKg: (Number(price.price_per_bag) / packKg).toLocaleString(undefined, { maximumFractionDigits: 2 }),
                })
              : t("app.noActivePriceLabel")}
            {total !== null && ` · ${t("app.grandTotalLabel", { total: total.toLocaleString() })}`}
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="order-needed-by">{t("formLabels.neededByDate")}</Label>
          <EthiopianDatePicker id="order-needed-by" value={neededBy} onChange={setNeededBy} language={language} mode="future-only" />
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor="order-note">{t("formLabels.notes")}</Label>
          <Input id="order-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>

        {error && <p className="text-sm text-status-error sm:col-span-2">{error}</p>}

        <Button onClick={handleSubmit} disabled={isPending || !customerId || !productId || bags === null} className="sm:col-span-2 sm:w-fit">
          {t("buttonsAndActions.submit")}
        </Button>
      </CardContent>

      <Dialog open={showConfirm} onOpenChange={setShowConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("app.confirmBeforeSubmitTitle")}</DialogTitle>
            <DialogDescription asChild>
              <div className="flex flex-col gap-1">
                {priceChange && (
                  <p>
                    {t("app.priceChangedLineLabel", {
                      product: products.find((p) => p.id === productId)?.name ?? "—",
                      newPrice: priceChange.newPrice.toLocaleString(),
                      oldPrice: priceChange.oldPrice.toLocaleString(),
                      total: priceChange.newTotal.toLocaleString(),
                    })}
                  </p>
                )}
                {bags !== null && !isWholeBags(bags) && (
                  <p>{t("app.partialBagConfirmLabel", { kg: formatQuantityNumber(bags * packKg), bags: formatQuantityNumber(bags) })}</p>
                )}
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
    </Card>
  );
}
