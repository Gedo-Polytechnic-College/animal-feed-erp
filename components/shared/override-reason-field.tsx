"use client";

import { useTranslations } from "next-intl";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";

/** The one shared override-reason field, used by every approval dialog
 * that supports an Admin override (purchase approval, price-proposal
 * decision, formula-version approval, void decision, stock-adjustment
 * decision, wastage decision, purchase-resolution decision). */
export function OverrideReasonField({
  value,
  onChange,
  note,
  id = "override-reason",
}: {
  value: string;
  onChange: (value: string) => void;
  note?: string;
  id?: string;
}) {
  const t = useTranslations();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{t("app.overrideReason")}</Label>
      {note && <p className="text-xs text-foreground/60">{note}</p>}
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
