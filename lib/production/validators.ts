import { z } from "zod";

export const batchLineInputSchema = z.object({
  raw_material_id: z.string().uuid(),
  actual_kg: z.coerce.number().min(0, "Actual kg must be zero or more."),
});

/** P-06. Q15: bags_shortfall_reason is enforced server-side (save_batch) when
 * bags produced is fewer than expected -- validated there, not just here,
 * since the function is the only place that knows bags_expected.
 * Phase 4.2 item 4: workers are no longer picked per batch -- save_batch
 * derives them from that day's worker_attendance instead. */
export const saveBatchSchema = z.object({
  product_id: z.string().uuid("Choose a product."),
  batch_date: z.string().optional().nullable(),
  bags_planned: z.coerce.number().positive("Bags planned must be greater than zero."),
  lines: z.array(batchLineInputSchema).min(1, "At least one ingredient quantity is required."),
  bags_produced: z.coerce.number().min(0, "Bags produced is required."),
  kan_daaku_used: z.boolean().default(false),
  kan_waliiti_maku_used: z.boolean().default(false),
  machine_note: z.string().trim().max(2000).optional().nullable(),
  bags_shortfall_reason: z.string().trim().max(2000).optional().nullable(),
});

export type SaveBatchFormValues = z.infer<typeof saveBatchSchema>;

export const decideBatchVarianceSchema = z.object({
  batch_id: z.string().uuid(),
  approved: z.boolean(),
  comment: z.string().trim().min(1, "A comment is required."),
});

export type DecideBatchVarianceFormValues = z.infer<typeof decideBatchVarianceSchema>;
