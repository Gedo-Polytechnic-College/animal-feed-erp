"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ReceivePaymentDialog } from "../../sales/receive-payment-dialog";

/** S-09: defaults to the customer's oldest unpaid sale (the Seller may
 * still choose a different one from the ledger below). */
export function ReceivePaymentQuickButton({ saleId, balance }: { saleId: string; balance: number }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>{t("app.receivePaymentTitle")}</Button>
      <ReceivePaymentDialog saleId={saleId} balance={balance} open={open} onOpenChange={setOpen} />
    </>
  );
}
