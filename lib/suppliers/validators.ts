import { z } from "zod";
import { optionalPhoneSchema } from "@/lib/shared/phone";

export const supplierSchema = z.object({
  name: z.string().trim().min(1, "Name is required."),
  phone: optionalPhoneSchema,
  town: z.string().trim().max(200).optional().nullable(),
  kebele: z.string().trim().max(200).optional().nullable(),
  contact_person: z.string().trim().max(200).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export type SupplierFormValues = z.infer<typeof supplierSchema>;
