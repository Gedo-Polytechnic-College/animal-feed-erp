import { z } from "zod";

export const rawMaterialSchema = z.object({
  name: z.string().trim().min(1, "Name is required."),
  unit: z.string().trim().min(1, "Unit is required.").default("kg"),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export type RawMaterialFormValues = z.infer<typeof rawMaterialSchema>;
