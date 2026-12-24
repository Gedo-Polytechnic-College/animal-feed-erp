import { z } from "zod";
import { overrideReasonSchema } from "@/lib/shared/override-reason";

/** Phase 7A item 4. Production requests raw_material or production-area
 * finished_goods; the Seller requests seller-warehouse finished_goods
 * only -- enforced again in request_wastage. Note is required only
 * when reason is "other" -- enforced again there too. */
export const requestWastageSchema = z
  .object({
    item_type: z.enum(["raw_material", "finished_goods"]),
    quantity: z.coerce.number().positive("Quantity must be greater than zero."),
    unit: z.enum(["kg", "bags"]),
    reason: z.enum(["moisture_mould", "rodents_pests", "torn_bag", "expired", "other"]),
    note: z.string().trim().max(2000).optional().nullable(),
    raw_material_id: z.string().uuid().optional().nullable(),
    product_id: z.string().uuid().optional().nullable(),
    location: z.enum(["production_area", "seller_warehouse"]).optional().nullable(),
    wastage_date: z.string().optional().nullable(),
    backdate_reason: z.string().trim().max(2000).optional().nullable(),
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
  })
  .refine((v) => v.reason !== "other" || !!v.note?.trim(), {
    message: "A note is required when the reason is \"other\".",
    path: ["note"],
  });

export type RequestWastageFormValues = z.infer<typeof requestWastageSchema>;

/** Main Admin only decides. decide_wastage (0148) requires an override
 * reason whenever Main Admin is also who requested it. */
export const decideWastageSchema = z.object({
  wastage_id: z.string().uuid(),
  approved: z.boolean(),
  decision_reason: z.string().trim().min(1, "A decision reason is required."),
  override_reason: overrideReasonSchema,
});

export type DecideWastageFormValues = z.infer<typeof decideWastageSchema>;
