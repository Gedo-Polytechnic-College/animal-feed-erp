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
import { saveIngredientNutrients } from "@/lib/formulas/actions";
import type { RawMaterial, RawMaterialWac, NutrientDefinition, IngredientNutrient } from "@/lib/supabase/types";

function PriceDisplay({ value }: { value: number | null | undefined }) {
  const t = useTranslations();
  if (value === null || value === undefined) return <Badge status="pending">{t("app.pendingNoPurchasesYet")}</Badge>;
  return <span className="text-sm font-medium">{value.toLocaleString()}</span>;
}

/** F-05: name and unit are editable; WAC/latest price are real now (Phase 3),
 * read-only here -- they come from approved purchases, never typed in. */
export function IngredientForm({
  rawMaterial,
  wac,
  definitions = [],
  nutrients = [],
}: {
  rawMaterial?: RawMaterial;
  wac?: RawMaterialWac | null;
  definitions?: NutrientDefinition[];
  nutrients?: IngredientNutrient[];
}) {
  const t = useTranslations();
  const router = useRouter();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState(rawMaterial?.name ?? "");
  const [unit, setUnit] = useState(rawMaterial?.unit ?? "kg");
  const [notes, setNotes] = useState(rawMaterial?.notes ?? "");
  const [error, setError] = useState<string | null>(null);

  const initialNutrients = new Map(nutrients.map((n) => [n.nutrient_code, n.value]));
  const [nutrientInputs, setNutrientInputs] = useState<Record<string, string>>(
    Object.fromEntries(definitions.map((d) => [d.code, String(initialNutrients.get(d.code) ?? "")])),
  );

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

  function handleSaveNutrients() {
    if (!rawMaterial) return;
    startTransition(async () => {
      const result = await saveIngredientNutrients({
        raw_material_id: rawMaterial.id,
        values: definitions.map((d) => {
          const raw = nutrientInputs[d.code] ?? "";
          return { nutrient_code: d.code, value: raw === "" ? null : Number(raw) };
        }),
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      toast({ title: t("messagesAndValidation.profileSaved") });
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
            <PriceDisplay value={wac?.wac_per_kg} />
          </div>
          <div>
            <p className="text-xs text-foreground/60">{t("app.latestPriceLabel")}</p>
            <PriceDisplay value={wac?.latest_price_per_kg} />
          </div>
        </CardContent>
      </Card>

      {rawMaterial && definitions.length > 0 && (
        <Card className="sm:col-span-3">
          <CardHeader>
            <CardTitle className="text-sm">{t("menuFormulaManager.nutrition")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-4">
            {definitions.map((d) => (
              <div key={d.code} className="flex flex-col gap-1.5">
                <Label htmlFor={`ingredient-nutrient-${d.code}`}>
                  {d.label_en} ({d.unit})
                </Label>
                <Input
                  id={`ingredient-nutrient-${d.code}`}
                  type="number"
                  min="0"
                  step="0.01"
                  value={nutrientInputs[d.code] ?? ""}
                  onChange={(e) => setNutrientInputs((prev) => ({ ...prev, [d.code]: e.target.value }))}
                  placeholder={t("app.leaveBlankUnknown")}
                />
              </div>
            ))}
            <Button variant="outline" onClick={handleSaveNutrients} disabled={isPending} className="w-fit sm:col-span-4">
              {t("buttonsAndActions.save")}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
