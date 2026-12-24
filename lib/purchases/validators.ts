import { z } from "zod";

/** M-03: raw material, supplier, quantity and unit price required. Q3 (decided,
 * refined): no payment fields here at all -- User 5 records every payment separately. */
export const purchaseDraftSchema = z.object({
  raw_material_id: z.string().uuid("Raw material is required."),
  supplier_id: z.string().uuid("Supplier is required."),
  quantity_kg: z.coerce.number().positive("Quantity must be greater than zero."),
  unit_price: z.coerce.number().positive("Unit price must be greater than zero."),
  purchase_location: z.string().trim().max(200).optional().nullable(),
  purchase_date: z.string().optional().nullable(),
  vehicle_plate: z.string().trim().max(50).optional().nullable(),
  transport_fee: z.coerce.number().nonnegative().optional().nullable(),
  transport_fee_payee: z.string().trim().max(200).optional().nullable(),
  note: z.string().trim().max(2000).optional().nullable(),
  backdate_reason: z.string().trim().max(2000).optional().nullable(),
});

export type PurchaseDraftFormValues = z.infer<typeof purchaseDraftSchema>;

export const rejectPurchaseSchema = z.object({
  reason: z.string().trim().min(1, "A reason is required."),
});

export const rmReceiptSchema = z.object({
  purchase_id: z.string().uuid("Choose a purchase."),
  received_qty_kg: z.coerce.number().positive("Received quantity must be greater than zero."),
  vehicle_plate: z.string().trim().max(50).optional().nullable(),
  note: z.string().trim().max(2000).optional().nullable(),
  received_at: z.string().optional().nullable(),
  backdate_reason: z.string().trim().max(2000).optional().nullable(),
});

export type RmReceiptFormValues = z.infer<typeof rmReceiptSchema>;

export const resolutionTypeEnum = z.enum([
  "return_to_supplier",
  "accept_under_corrected_purchase",
  "write_off_loss",
  "partial_return_partial_accept",
]);

export const proposeResolutionSchema = z.object({
  purchase_id: z.string().uuid(),
  resolution_type: resolutionTypeEnum,
  proposed_quantity_kg: z.coerce.number().positive("Proposed quantity must be greater than zero."),
  accepted_quantity_kg: z.coerce.number().nonnegative().optional().nullable(),
  corrected_purchase_id: z.string().uuid().optional().nullable(),
  reason: z.string().trim().min(1, "A reason is required."),
});

export type ProposeResolutionFormValues = z.infer<typeof proposeResolutionSchema>;

export const supplierReturnSchema = z.object({
  resolution_id: z.string().uuid(),
  returned_qty_kg: z.coerce.number().positive("Returned quantity must be greater than zero."),
  vehicle_plate: z.string().trim().max(50).optional().nullable(),
  note: z.string().trim().max(2000).optional().nullable(),
});

export const supplierPaymentSchema = z.object({
  purchase_id: z.string().uuid(),
  amount: z.coerce.number().positive("Payment amount must be greater than zero."),
  reference: z.string().trim().max(200).optional().nullable(),
  note: z.string().trim().max(2000).optional().nullable(),
});

export type SupplierPaymentFormValues = z.infer<typeof supplierPaymentSchema>;

export const closeDeliverySchema = z.object({
  purchase_id: z.string().uuid(),
  reason: z.string().trim().min(1, "A reason is required."),
});
