import { z } from "zod";
import { requiredPhoneSchema } from "@/lib/shared/phone";

/** S-06: "Name, phone, town required; phone format +251…" */
export const customerSchema = z.object({
  name: z.string().trim().min(1, "Name is required."),
  phone: requiredPhoneSchema,
  town: z.string().trim().min(1, "Town is required."),
  kebele: z.string().trim().max(200).optional().nullable(),
  type: z.enum(["individual", "business"]).default("individual"),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export type CustomerFormValues = z.infer<typeof customerSchema>;

/**
 * S-06: a duplicate phone is a warning, not a block (phone is not
 * DB-unique). Pure so it's testable without a database — the server
 * action feeds it whatever rows share the phone number.
 */
export function describeDuplicatePhone<T extends { name: string }>(matches: T[]): string | null {
  if (matches.length === 0) return null;
  return matches.map((m) => m.name).join(", ");
}
