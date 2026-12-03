"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { createRawMaterial, updateRawMaterial } from "@/lib/raw-materials/actions";
import type { RawMaterial } from "@/lib/supabase/types";

/** F-05: name and unit are editable; price/WAC are locked (Phase 2 adds purchases). */
export function IngredientForm({ rawMaterial }: { rawMaterial?: RawMaterial }) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState(rawMaterial?.name ?? "");
  const [unit, setUnit] = useState(rawMaterial?.unit ?? "kg");
  const [notes, setNotes] = useState(rawMaterial?.notes ?? "");
  const [error, setError] = useState<string | null>(null);

  function handleSave() {
    startTransition(async () => {
      const input = { name, unit, notes: notes || undefined };
      const result = rawMaterial
        ? await updateRawMaterial(rawMaterial.id, input)
        : await createRawMaterial(input);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("messagesAndValidation.profileSaved") });
      router.push("/ingredients");
    });
  }

  return (
    <div className="flex flex-col gap-4 sm:grid sm:grid-cols-3 sm:gap-6">
      <Card className="sm:col-span-2">
        <CardHeader>
          <CardTitle>{rawMaterial ? t("app.editIngredient") : t("menuFormulaManager.addIngredient")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ingredient-name">
              {t("formLabels.ingredient")} <span aria-hidden>*</span>
            </Label>
            <Input id="ingredient-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ingredient-unit">
              {t("app.unit")} <span aria-hidden>*</span>
            </Label>
            <Input id="ingredient-unit" value={unit} onChange={(e) => setUnit(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ingredient-notes">{t("formLabels.notes")}</Label>
            <Input id="ingredient-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          {error && <p className="text-sm text-status-error">{error}</p>}

          <div className="flex gap-2">
            <Button onClick={handleSave} disabled={isPending}>
              {t("buttonsAndActions.save")}
            </Button>
            <Button variant="outline" onClick={() => router.push("/ingredients")} disabled={isPending}>
              {t("buttonsAndActions.cancel")}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("app.priceSummaryTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div>
            <p className="text-xs text-foreground/60">{t("app.wacLabel")}</p>
            <Badge status="pending">{t("app.pendingNoPurchasesYet")}</Badge>
          </div>
          <div>
            <p className="text-xs text-foreground/60">{t("app.latestPriceLabel")}</p>
            <Badge status="pending">{t("app.pendingNoPurchasesYet")}</Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
