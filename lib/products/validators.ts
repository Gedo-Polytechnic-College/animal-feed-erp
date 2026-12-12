import { z } from "zod";

/** Phase 7B item 1: create_product/update_product (0133) re-validate all
 * of this server-side -- this schema only avoids an obviously-bad round
 * trip (blank name, zero bag weight). */
export const productSchema = z.object({
  name: z.string().trim().min(1, "A name is required."),
  description_key: z.string().trim().min(1, "A description key is required."),
  pack_kg: z.coerce.number().positive("Bag weight (kg) must be greater than zero."),
  animal_category_code: z.string().min(1, "Choose an animal category."),
  animal_breed_type_code: z.string().trim().optional().nullable(),
  animal_stage_code: z.string().trim().optional().nullable(),
});

export type ProductFormValues = z.infer<typeof productSchema>;
