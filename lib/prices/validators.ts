import { z } from "zod";
import { overrideReasonSchema } from "@/lib/shared/override-reason";

/** M-09. Q6: a standard price (customer_id omitted) or a special
 * customer price (customer_id given) go through the same proposal. */
export const proposePriceSchema = z.object({
  product_id: z.string().uuid("Choose a product."),
  price_per_bag: z.coerce.number().positive("Price per bag must be greater than zero."),
  reason: z.string().trim().min(1, "A reason is required."),
  customer_id: z.string().uuid().optional().nullable(),
});

export type ProposePriceFormValues = z.infer<typeof proposePriceSchema>;

/** M-08/MM-06. Q6: nobody approves their own proposal, except User 5 as
 * an Admin override with a reason -- enforced here and in decide_price_proposal. */
export const decidePriceProposalSchema = z
  .object({
    proposal_id: z.string().uuid(),
    approved: z.boolean(),
    decision_reason: z.string().trim().max(2000).optional().nullable(),
    override_reason: overrideReasonSchema,
  })
  .refine((v) => v.approved || (v.decision_reason && v.decision_reason.length > 0), {
    message: "A reason is required to reject a proposal.",
    path: ["decision_reason"],
  });

export type DecidePriceProposalFormValues = z.infer<typeof decidePriceProposalSchema>;
