"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { proposePrice } from "@/lib/prices/actions";
import type { Product, Customer } from "@/lib/supabase/types";

/** M-09: propose a standard price, or (with a customer chosen) a special
 * customer price -- the same proposal either way (Q6). */
export function ProposePriceDialog({
  open,
  onOpenChange,
  products,
  customers,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: Product[];
  customers: Customer[];
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [customerId, setCustomerId] = useState("");
  const [price, setPrice] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setProductId(products[0]?.id ?? "");
    setCustomerId("");
    setPrice("");
    setReason("");
    setError(null);
  }

  function handleSubmit() {
    setError(null);
    startTransition(async () => {
      const result = await proposePrice({
        product_id: productId,
        price_per_bag: Number(price),
        reason,
        customer_id: customerId || null,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("app.priceProposalSubmitted") });
      reset();
      onOpenChange(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); onOpenChange(v); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("menuManagement.proposePrice")}</DialogTitle>
          <DialogDescription>{t("app.proposePriceDialogBody")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="price-product">{t("formLabels.product")} <span aria-hidden>*</span></Label>
            <select
              id="price-product"
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="price-customer">{t("app.specialPriceForCustomerLabel")}</Label>
            <select
              id="price-customer"
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              <option value="">{t("app.standardPriceOptionLabel")}</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="price-amount">{t("menuManagement.sellingPrices")} <span aria-hidden>*</span></Label>
            <Input id="price-amount" type="number" min="0" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="price-reason">{t("formLabels.reason")} <span aria-hidden>*</span></Label>
            <Input id="price-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          {error && <p className="text-sm text-status-error">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
            {t("buttonsAndActions.cancel")}
          </Button>
          <Button onClick={handleSubmit} disabled={isPending || !productId || !price || !reason.trim()}>
            {t("buttonsAndActions.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
