import { z } from "zod";

export const transferLineInputSchema = z.object({
  product_id: z.string().uuid(),
  bags_sent: z.coerce.number().positive("Bags sent must be greater than zero."),
});

/** P-12. */
export const sendTransferSchema = z.object({
  lines: z.array(transferLineInputSchema).min(1, "At least one product line is required."),
  vehicle_plate: z.string().trim().max(50).optional().nullable(),
  dispatch_at: z.string().optional().nullable(),
  note: z.string().trim().max(2000).optional().nullable(),
  backdate_reason: z.string().trim().max(2000).optional().nullable(),
});

export type SendTransferFormValues = z.infer<typeof sendTransferSchema>;

/** S-17. Q13: exact match (matches=true) or a required mismatch note. */
export const confirmTransferReceiptSchema = z
  .object({
    transfer_id: z.string().uuid(),
    matches: z.boolean(),
    mismatch_note: z.string().trim().max(2000).optional().nullable(),
  })
  .refine((v) => v.matches || (v.mismatch_note && v.mismatch_note.length > 0), {
    message: "A note is required when the count does not match.",
    path: ["mismatch_note"],
  });

export type ConfirmTransferReceiptFormValues = z.infer<typeof confirmTransferReceiptSchema>;

export const addTransferFindingsSchema = z.object({
  transfer_case_id: z.string().uuid(),
  findings: z.string().trim().min(1, "Findings are required."),
});

export type AddTransferFindingsFormValues = z.infer<typeof addTransferFindingsSchema>;

/** MM-29, Q13 (decided): cancel_and_return is the only decision. */
export const decideTransferCaseSchema = z.object({
  transfer_case_id: z.string().uuid(),
  decision_reason: z.string().trim().min(1, "A decision reason is required."),
});

export type DecideTransferCaseFormValues = z.infer<typeof decideTransferCaseSchema>;
