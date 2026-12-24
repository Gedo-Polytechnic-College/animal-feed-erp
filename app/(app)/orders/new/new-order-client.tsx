"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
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
import { useToast } from "@/hooks/use-toast";
import { createCustomerOrder } from "@/lib/customer-orders/actions";
import { formatQuantityNumber, isWholeBags } from "@/lib/units/quantity";
import type { Customer, Product } from "@/lib/supabase/types";

export function NewOrderClient({ customers, products }: { customers: Customer[]; products: Product[] }) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [customerId, setCustomerId] = useState(customers[0]?.id ?? "");
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [bags, setBags] = useState<number | null>(null);
  const [neededBy, setNeededBy] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showPartialConfirm, setShowPartialConfirm] = useState(false);

  const packKg = products.find((p) => p.id === productId)?.pack_kg ?? 50;

  function handleSubmit() {
    if (bags === null) return;
    if (!isWholeBags(bags)) {
      setShowPartialConfirm(true);
      return;
    }
    doSubmit();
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
        <FgQuantityBagsInput
          idPrefix="order"
          quantityId="order-bags"
          label={t("formLabels.bags")}
          packKg={packKg}
          minKg={1}
          onBagsChange={setBags}
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="order-needed-by">{t("formLabels.neededByDate")}</Label>
          <Input id="order-needed-by" type="date" value={neededBy} onChange={(e) => setNeededBy(e.target.value)} />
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

      <Dialog open={showPartialConfirm} onOpenChange={setShowPartialConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("app.partialBagConfirmTitle")}</DialogTitle>
            <DialogDescription>
              {bags !== null &&
                t("app.partialBagConfirmLabel", { kg: formatQuantityNumber(bags * packKg), bags: formatQuantityNumber(bags) })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPartialConfirm(false)} disabled={isPending}>
              {t("buttonsAndActions.cancel")}
            </Button>
            <Button onClick={() => { setShowPartialConfirm(false); doSubmit(); }} disabled={isPending}>
              {t("buttonsAndActions.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
