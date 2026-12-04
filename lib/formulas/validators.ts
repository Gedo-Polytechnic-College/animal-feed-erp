import { z } from "zod";

export const formulaLineSchema = z.object({
  raw_material_id: z.string().uuid("Choose an ingredient."),
  inclusion_percent: z.coerce.number().positive("Inclusion % must be greater than zero."),
});

/** F-06: product_id is required only when starting a brand-new draft;
 * formula_version_id identifies an existing draft to keep editing. */
export const saveFormulaDraftSchema = z.object({
  product_id: z.string().uuid(),
  formula_version_id: z.string().uuid().optional().nullable(),
  lines: z.array(formulaLineSchema).min(1, "At least one ingredient is required."),
});

export type SaveFormulaDraftFormValues = z.infer<typeof saveFormulaDraftSchema>;

export const nutrientValueSchema = z.object({
  nutrient_code: z.string().min(1),
  value: z.coerce.number().min(0, "Numbers must be zero or more.").optional().nullable(),
});

/** F-05: a missing/blank value clears that nutrient row -- never a guessed 0. */
export const ingredientNutrientsSchema = z.object({
  raw_material_id: z.string().uuid(),
  values: z.array(nutrientValueSchema),
});

export type IngredientNutrientsFormValues = z.infer<typeof ingredientNutrientsSchema>;

export const nutrientDefinitionSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Code is required.")
    .regex(/^[a-z][a-z0-9_]*$/, "Use lowercase letters, numbers and underscores only."),
  label_en: z.string().trim().min(1, "Label is required."),
  unit: z.string().trim().min(1, "Unit is required."),
  display_order: z.coerce.number().int().optional(),
});

export type NutrientDefinitionFormValues = z.infer<typeof nutrientDefinitionSchema>;
