"use client";

import { useMemo, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { localizedLabel } from "@/lib/i18n/localized-label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { saveIngredientNutrients, createNutrientDefinition } from "@/lib/formulas/actions";
import type { RawMaterial, NutrientDefinition, IngredientNutrient } from "@/lib/supabase/types";

export function NutritionClient({
  rawMaterials,
  definitions,
  values,
  canEdit,
}: {
  rawMaterials: RawMaterial[];
  definitions: NutrientDefinition[];
  values: IngredientNutrient[];
  canEdit: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [rawMaterialId, setRawMaterialId] = useState(rawMaterials[0]?.id ?? "");
  const [defs, setDefs] = useState(definitions);
  const [error, setError] = useState<string | null>(null);

  const [newCode, setNewCode] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [newUnit, setNewUnit] = useState("");

  const valuesForMaterial = useMemo(
    () => new Map(values.filter((v) => v.raw_material_id === rawMaterialId).map((v) => [v.nutrient_code, v.value])),
    [values, rawMaterialId],
  );

  const [inputs, setInputs] = useState<Record<string, string>>({});

  function valueFor(code: string): string {
    if (inputs[`${rawMaterialId}:${code}`] !== undefined) return inputs[`${rawMaterialId}:${code}`];
    const existing = valuesForMaterial.get(code);
    return existing === undefined ? "" : String(existing);
  }

  function setValueFor(code: string, v: string) {
    setInputs((prev) => ({ ...prev, [`${rawMaterialId}:${code}`]: v }));
  }

  function handleSave() {
    setError(null);
    startTransition(async () => {
      const result = await saveIngredientNutrients({
        raw_material_id: rawMaterialId,
        values: defs.map((d) => {
          const raw = valueFor(d.code);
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

  function handleAddDefinition() {
    setError(null);
    startTransition(async () => {
      const result = await createNutrientDefinition({ code: newCode, label_en: newLabel, unit: newUnit });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setDefs((prev) => [...prev, { code: newCode, label_en: newLabel, label_om: null, unit: newUnit, display_order: prev.length + 1, active: true, created_at: new Date().toISOString(), created_by: null }]);
      setNewCode("");
      setNewLabel("");
      setNewUnit("");
      toast({ title: t("app.nutrientTypeAdded") });
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardContent className="flex flex-col gap-1.5 pt-6">
          <Label htmlFor="nutrition-material">{t("formLabels.ingredient")}</Label>
          <select
            id="nutrition-material"
            value={rawMaterialId}
            onChange={(e) => setRawMaterialId(e.target.value)}
            className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
          >
            {rawMaterials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("menuFormulaManager.nutrition")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          {defs.map((d) => (
            <div key={d.code} className="flex flex-col gap-1.5">
              <Label htmlFor={`nutrient-${d.code}`}>
                {localizedLabel(d, locale)} ({d.unit})
              </Label>
              <Input
                id={`nutrient-${d.code}`}
                type="number"
                min="0"
                step="0.01"
                value={valueFor(d.code)}
                onChange={(e) => setValueFor(d.code, e.target.value)}
                placeholder={t("app.leaveBlankUnknown")}
                disabled={!canEdit}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      {error && <p className="text-sm text-status-error">{error}</p>}

      {canEdit && (
        <Button onClick={handleSave} disabled={isPending} className="w-fit">
          {t("buttonsAndActions.save")}
        </Button>
      )}

      {canEdit && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t("app.addNutrientTypeTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-4">
            <Input placeholder={t("app.nutrientCodeLabel")} value={newCode} onChange={(e) => setNewCode(e.target.value)} />
            <Input placeholder={t("app.nutrientLabelLabel")} value={newLabel} onChange={(e) => setNewLabel(e.target.value)} />
            <Input placeholder={t("app.unit")} value={newUnit} onChange={(e) => setNewUnit(e.target.value)} />
            <Button variant="outline" onClick={handleAddDefinition} disabled={isPending || !newCode || !newLabel || !newUnit}>
              {t("buttonsAndActions.add")}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
