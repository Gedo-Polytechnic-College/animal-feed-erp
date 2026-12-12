/**
 * Phase 7B item 3: weighted nutrient totals for the Formula Builder's
 * advisory warning. A total is unknown (null), never a guessed 0, when
 * any ingredient in the formula has no recorded value for that nutrient
 * -- same "blank means unknown" rule ingredient_nutrients (0037) itself
 * uses. This is advisory only: it never blocks saving or approving.
 */
export function computeWeightedNutrientTotals(
  lines: { raw_material_id: string; inclusion_percent: number }[],
  nutrientCodes: string[],
  ingredientNutrients: { raw_material_id: string; nutrient_code: string; value: number }[],
): Record<string, number | null> {
  const valueByMaterialAndCode = new Map<string, number>();
  for (const row of ingredientNutrients) {
    valueByMaterialAndCode.set(`${row.raw_material_id}:${row.nutrient_code}`, row.value);
  }

  const result: Record<string, number | null> = {};
  for (const code of nutrientCodes) {
    let total = 0;
    let allKnown = true;
    for (const line of lines) {
      const value = valueByMaterialAndCode.get(`${line.raw_material_id}:${code}`);
      if (value === undefined) {
        allKnown = false;
        break;
      }
      total += (line.inclusion_percent / 100) * value;
    }
    result[code] = allKnown ? Math.round(total * 10000) / 10000 : null;
  }
  return result;
}

export type NutrientTargetStatus = "ok" | "below_min" | "above_max" | "unknown";

export function nutrientTargetStatus(
  total: number | null,
  minValue: number | null,
  maxValue: number | null,
): NutrientTargetStatus {
  if (total === null) return "unknown";
  if (minValue === null && maxValue === null) return "unknown";
  if (minValue !== null && total < minValue) return "below_min";
  if (maxValue !== null && total > maxValue) return "above_max";
  return "ok";
}
