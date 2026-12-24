import { z } from "zod";
import { overrideReasonSchema } from "@/lib/shared/override-reason";

export const saleLineInputSchema = z.object({
  product_id: z.string().uuid(),
  bags: z.coerce.number().positive("Bags must be greater than zero."),
});

const paymentMethodSchema = z.enum(["cash", "bank_transfer"]);
const driverPaidBySchema = z.enum(["company", "customer_direct"]);

/** S-02. Q6: price is copied server-side (save_sale), never sent from
 * the client. Q7: a delivery's transport fee is recorded separately
 * and never joins the sale total. Q8: bank transfer needs a reference,
 * checked here and again in save_sale. */
export const saveSaleSchema = z
  .object({
    customer_id: z.string().uuid("Choose a customer."),
    gov_receipt_no: z.string().trim().min(1, "A government receipt number is required."),
    lines: z.array(saleLineInputSchema).min(1, "At least one product line is required."),
    payment_type: z.enum(["cash", "partial", "credit"]),
    sale_date: z.string().optional().nullable(),
    amount_received: z.coerce.number().min(0).optional().nullable(),
    payment_method: paymentMethodSchema.optional().nullable(),
    payment_reference: z.string().trim().max(200).optional().nullable(),

    has_delivery: z.boolean().default(false),
    delivery_destination: z.string().trim().max(200).optional().nullable(),
    delivery_vehicle_plate: z.string().trim().max(50).optional().nullable(),
    delivery_driver_name: z.string().trim().max(200).optional().nullable(),
    delivery_driver_phone: z.string().trim().max(50).optional().nullable(),
    delivery_date: z.string().optional().nullable(),
    delivery_note: z.string().trim().max(2000).optional().nullable(),
    driver_paid_by: driverPaidBySchema.optional().nullable(),
    direct_payment_note: z.string().trim().max(2000).optional().nullable(),
    transport_fee_amount: z.coerce.number().min(0).optional().nullable(),
    transport_fee_method: paymentMethodSchema.optional().nullable(),
    transport_fee_reference: z.string().trim().max(200).optional().nullable(),
    backdate_reason: z.string().trim().max(2000).optional().nullable(),
  })
  .refine((v) => v.payment_type === "credit" || !!v.payment_method, {
    message: "A payment method is required.",
    path: ["payment_method"],
  })
  .refine((v) => v.payment_method !== "bank_transfer" || !!v.payment_reference, {
    message: "A reference is required for a bank transfer.",
    path: ["payment_reference"],
  })
  .refine(
    (v) => v.driver_paid_by !== "company" || !v.transport_fee_amount || v.transport_fee_method !== "bank_transfer" || !!v.transport_fee_reference,
    { message: "A reference is required for a bank transfer.", path: ["transport_fee_reference"] },
  );

export type SaveSaleFormValues = z.infer<typeof saveSaleSchema>;

/** S-09/S-10. Q8: bank transfer needs a reference. Repayments go
 * against one sale, never the aggregate customer balance. */
export const receivePaymentSchema = z
  .object({
    sale_id: z.string().uuid(),
    amount: z.coerce.number().positive("Amount must be greater than zero."),
    method: paymentMethodSchema,
    reference: z.string().trim().max(200).optional().nullable(),
    note: z.string().trim().max(2000).optional().nullable(),
  })
  .refine((v) => v.method !== "bank_transfer" || !!v.reference, {
    message: "A reference is required for a bank transfer.",
    path: ["reference"],
  });

export type ReceivePaymentFormValues = z.infer<typeof receivePaymentSchema>;

/** S-03/S-04. Q12. */
export const requestVoidSchema = z.object({
  sale_id: z.string().uuid(),
  reason: z.string().trim().min(1, "A reason is required."),
  bags_handed_over: z.boolean(),
});

export type RequestVoidFormValues = z.infer<typeof requestVoidSchema>;

/** MM-29. Q12: only User 5 decides, with a reason. */
export const decideVoidSchema = z
  .object({
    void_request_id: z.string().uuid(),
    approved: z.boolean(),
    decision_reason: z.string().trim().min(1, "A decision reason is required."),
    override_reason: overrideReasonSchema,
  })
  .transform((v) => v);

export type DecideVoidFormValues = z.infer<typeof decideVoidSchema>;

/** S-04. Q12: the Seller records the physical return, split
 * fit-for-resale vs damaged. */
export const recordPhysicalReturnSchema = z.object({
  void_request_id: z.string().uuid(),
  bags_returned: z.coerce.number().positive("Bags returned must be greater than zero."),
  condition: z.enum(["fit_for_resale", "damaged"]),
});

export type RecordPhysicalReturnFormValues = z.infer<typeof recordPhysicalReturnSchema>;

export const verifyReturnSchema = z.object({
  return_id: z.string().uuid(),
});

export type VerifyReturnFormValues = z.infer<typeof verifyReturnSchema>;

/** MM-29. Q12: only User 5 records a refund, never above the amount received. */
export const recordRefundSchema = z
  .object({
    void_request_id: z.string().uuid(),
    amount: z.coerce.number().positive("Amount must be greater than zero."),
    method: paymentMethodSchema,
    reference: z.string().trim().max(200).optional().nullable(),
    note: z.string().trim().max(2000).optional().nullable(),
  })
  .refine((v) => v.method !== "bank_transfer" || !!v.reference, {
    message: "A reference is required for a bank transfer.",
    path: ["reference"],
  });

export type RecordRefundFormValues = z.infer<typeof recordRefundSchema>;
