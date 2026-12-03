"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmationDialog } from "@/components/states/confirmation-dialog";
import { useToast } from "@/hooks/use-toast";
import { createCustomer, findCustomersByPhone, updateCustomer } from "@/lib/customers/actions";
import { describeDuplicatePhone } from "@/lib/customers/validators";
import type { Customer, CustomerType } from "@/lib/supabase/types";

/** S-06: name, phone, town required; a duplicate phone warns but never blocks the save. */
export function CustomerForm({ customer }: { customer?: Customer }) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState(customer?.name ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const [town, setTown] = useState(customer?.town ?? "");
  const [kebele, setKebele] = useState(customer?.kebele ?? "");
  const [type, setType] = useState<CustomerType>(customer?.type ?? "individual");
  const [notes, setNotes] = useState(customer?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  function buildInput() {
    return { name, phone, town, kebele: kebele || undefined, type, notes: notes || undefined };
  }

  async function doSave() {
    const input = buildInput();
    const result = customer
      ? await updateCustomer(customer.id, input)
      : await createCustomer(input);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    toast({ title: t("messagesAndValidation.profileSaved") });
    router.push("/customers");
  }

  function handleSaveClick() {
    setError(null);
    startTransition(async () => {
      const matches = await findCustomersByPhone(phone, customer?.id);
      const warning = describeDuplicatePhone(matches);
      if (warning) {
        setDuplicateWarning(warning);
        return;
      }
      await doSave();
    });
  }

  function handleConfirmDuplicate() {
    setDuplicateWarning(null);
    startTransition(doSave);
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{customer ? t("menuSeller.editCustomer") : t("menuSeller.addCustomer")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="customer-name">
              {t("formLabels.customerOrBusinessName")} <span aria-hidden>*</span>
            </Label>
            <Input id="customer-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="customer-phone">
              {t("formLabels.phone")} <span aria-hidden>*</span>
            </Label>
            <Input
              id="customer-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+2519XXXXXXXX"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="customer-type">{t("formLabels.customerType")}</Label>
            <select
              id="customer-type"
              value={type}
              onChange={(e) => setType(e.target.value as CustomerType)}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
            >
              <option value="individual">{t("app.customerTypeIndividual")}</option>
              <option value="business">{t("app.customerTypeBusiness")}</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="customer-town">
              {t("formLabels.townLocation")} <span aria-hidden>*</span>
            </Label>
            <Input id="customer-town" value={town} onChange={(e) => setTown(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="customer-kebele">{t("formLabels.kebeleOrAddress")}</Label>
            <Input id="customer-kebele" value={kebele} onChange={(e) => setKebele(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="customer-notes">{t("formLabels.notes")}</Label>
            <Input id="customer-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          {error && <p className="text-sm text-status-error sm:col-span-2">{error}</p>}

          <div className="flex gap-2 sm:col-span-2">
            <Button onClick={handleSaveClick} disabled={isPending}>
              {t("buttonsAndActions.saveChanges")}
            </Button>
            <Button variant="outline" onClick={() => router.push("/customers")} disabled={isPending}>
              {t("buttonsAndActions.cancel")}
            </Button>
          </div>
        </CardContent>
      </Card>

      <ConfirmationDialog
        open={duplicateWarning !== null}
        onOpenChange={(open) => !open && setDuplicateWarning(null)}
        title={t("app.duplicatePhoneTitle")}
        description={t("app.duplicatePhoneBody", { names: duplicateWarning ?? "" })}
        confirmLabel={t("buttonsAndActions.saveChanges")}
        cancelLabel={t("buttonsAndActions.cancel")}
        onConfirm={handleConfirmDuplicate}
        confirming={isPending}
      />
    </div>
  );
}
