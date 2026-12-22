import { z } from "zod";
import { overrideReasonSchema } from "@/lib/shared/override-reason";

/** P-19, Q11. Production requests raw_material or production-area
 * finished_goods; the Seller requests seller-warehouse finished_goods
 * only -- enforced again in request_stock_adjustment. */
export const requestStockAdjustmentSchema = z
  .object({
    item_type: z.enum(["raw_material", "finished_goods"]),
    counted_quantity: z.coerce.number().min(0, "Counted quantity must be zero or more."),
    unit: z.enum(["kg", "bags"]),
    reason: z.string().trim().min(1, "A reason is required."),
    count_note: z.string().trim().min(1, "A note on how it was counted is required."),
    raw_material_id: z.string().uuid().optional().nullable(),
    product_id: z.string().uuid().optional().nullable(),
    location: z.enum(["production_area", "seller_warehouse"]).optional().nullable(),
  })
  .refine((v) => (v.item_type === "raw_material") === !!v.raw_material_id, {
    message: "Choose a raw material.",
    path: ["raw_material_id"],
  })
  .refine((v) => (v.item_type === "finished_goods") === !!v.product_id, {
    message: "Choose a product.",
    path: ["product_id"],
  })
  .refine((v) => (v.item_type === "finished_goods") === !!v.location, {
    message: "Choose a location.",
    path: ["location"],
  });

export type RequestStockAdjustmentFormValues = z.infer<typeof requestStockAdjustmentSchema>;

/** MM-29. Only User 5 decides. decide_adjustment (0148) requires an
 * override reason whenever User 5 is also who requested it. */
export const approveAdjustmentSchema = z.object({
  adjustment_id: z.string().uuid(),
  approved: z.boolean(),
  decision_reason: z.string().trim().min(1, "A decision reason is required."),
  override_reason: overrideReasonSchema,
});

export type ApproveAdjustmentFormValues = z.infer<typeof approveAdjustmentSchema>;
