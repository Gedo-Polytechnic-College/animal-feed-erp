import type { PurchaseStatus, ResolutionStatus, ReceiptStatus, PaymentStatus, OverpaidLabel } from "@/lib/supabase/types";

/** Maps each purchase status to its statusLabels.* i18n key and Badge status colour. */
export const PURCHASE_STATUS_META: Record<PurchaseStatus, { key: string; badge: string }> = {
  draft: { key: "statusLabels.draft", badge: "neutral" },
  waiting_u5: { key: "statusLabels.waitingForUser5", badge: "pending" },
  waiting_u4: { key: "statusLabels.waitingForUser4", badge: "pending" },
  fully_approved: { key: "statusLabels.fullyApproved", badge: "approved" },
  rejected: { key: "statusLabels.rejected", badge: "error" },
  rejected_goods_held: { key: "statusLabels.rejectedGoodsHeld", badge: "restricted" },
};

export const RESOLUTION_STATUS_META: Record<ResolutionStatus, { key: string; badge: string }> = {
  proposed: { key: "statusLabels.pending", badge: "pending" },
  approved: { key: "statusLabels.approved", badge: "approved" },
  rejected: { key: "statusLabels.rejected", badge: "error" },
};

export const RECEIPT_STATUS_META: Record<ReceiptStatus, { key: string; badge: string }> = {
  not_received: { key: "statusLabels.notReceived", badge: "neutral" },
  partly_received: { key: "statusLabels.partlyReceived", badge: "pending" },
  fully_received: { key: "statusLabels.fullyReceived", badge: "approved" },
};

export const PAYMENT_STATUS_META: Record<PaymentStatus, { key: string; badge: string }> = {
  unpaid: { key: "statusLabels.unpaid", badge: "neutral" },
  partly_paid: { key: "statusLabels.partlyPaid", badge: "pending" },
  paid: { key: "statusLabels.paid", badge: "approved" },
};

export const OVERPAID_LABEL_META: Record<OverpaidLabel, { key: string; badge: string }> = {
  advance: { key: "statusLabels.advance", badge: "info" },
  refund_due: { key: "statusLabels.refundDue", badge: "pending" },
};

export const RESOLUTION_TYPE_KEY: Record<string, string> = {
  return_to_supplier: "app.resolutionReturnToSupplier",
  accept_under_corrected_purchase: "app.resolutionAcceptUnderCorrected",
  write_off_loss: "app.resolutionWriteOffLoss",
  partial_return_partial_accept: "app.resolutionPartialReturnPartialAccept",
};
