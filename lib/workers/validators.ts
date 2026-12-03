import { z } from "zod";
import { optionalPhoneSchema } from "@/lib/shared/phone";

/** MM-09: worker detail beyond name/phone/active is pending Q27. */
export const workerSchema = z.object({
  full_name: z.string().trim().min(1, "Name is required."),
  phone: optionalPhoneSchema,
});

export type WorkerFormValues = z.infer<typeof workerSchema>;
