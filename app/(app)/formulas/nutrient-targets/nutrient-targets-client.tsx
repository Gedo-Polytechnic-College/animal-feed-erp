"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { saveProductNutrientTargets } from "@/lib/formulas/actions";
import type { Product, NutrientDefinition, ProductNutrientTarget } from "@/lib/supabase/types";

export function NutrientTargetsClient({
  products,
  definitions,
  targets,
  canEdit,
}: {
  products: Product[];
  definitions: NutrientDefinition[];
  targets: ProductNutrientTarget[];
  canEdit: boolean;
}) {
  const t = useTranslations();
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});

  const targetsForProduct = useMemo(
    () => new Map(targets.filter((x) => x.product_id === productId).map((x) => [x.nutrient_code, x])),
    [targets, productId],
  );

  function valueFor(code: string, bound: "min" | "max"): string {
    const key = `${productId}:${code}:${bound}`;
    if (inputs[key] !== undefined) return inputs[key];
    const existing = targetsForProduct.get(code);
    const stored = bound === "min" ? existing?.min_value : existing?.max_value;
    return stored === null || stored === undefined ? "" : String(stored);
  }

  function setValueFor(code: string, bound: "min" | "max", v: string) {
    setInputs((prev) => ({ ...prev, [`${productId}:${code}:${bound}`]: v }));
  }

  function handleSave() {
    setError(null);
    startTransition(async () => {
      const result = await saveProductNutrientTargets({
        product_id: productId,
        values: definitions.map((d) => {
          const min = valueFor(d.code, "min");
          const max = valueFor(d.code, "max");
          return {
            nutrient_code: d.code,
            min_value: min === "" ? null : Number(min),
            max_value: max === "" ? null : Number(max),
          };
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
    <div className="flex flex-col gap-4">
      <Card>
        <CardContent className="flex flex-col gap-1.5 pt-6">
          <Label htmlFor="nutrient-target-product">{t("app.chooseProductLabel")}</Label>
          <select
            id="nutrient-target-product"
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
            className="h-10 rounded-md border border-border bg-surface px-3 text-sm"
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{t("app.nutrientTargetsTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {definitions.map((d) => (
            <div key={d.code} className="flex flex-col gap-1.5">
              <Label>
                {d.label_en} ({d.unit})
              </Label>
              <div className="flex gap-2">
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={valueFor(d.code, "min")}
                  onChange={(e) => setValueFor(d.code, "min", e.target.value)}
                  placeholder={t("app.nutrientTargetMinLabel")}
                  disabled={!canEdit}
                />
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={valueFor(d.code, "max")}
                  onChange={(e) => setValueFor(d.code, "max", e.target.value)}
                  placeholder={t("app.nutrientTargetMaxLabel")}
                  disabled={!canEdit}
                />
              </div>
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
    </div>
  );
}
