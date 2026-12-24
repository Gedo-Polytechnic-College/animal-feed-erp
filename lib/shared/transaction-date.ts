import { getAddisTodayLocalDate } from "@/lib/i18n/format-date";

/**
 * TS mirror of validate_transaction_date (0158): the one shared date rule
 * behind save_sale, save_purchase_draft, save_batch, send_transfer,
 * record_rm_receipt and request_wastage. For immediate client-side
 * feedback (disabling future days, prompting for a reason) only -- the
 * database function is the real gate and is re-checked there regardless
 * of what this returns.
 */
export type TransactionDateCheck =
  | { ok: true }
  | { ok: false; error: "future" | "reason_required" | "too_far_back"; daysBack?: number };

function daysBetween(today: Date, date: Date): number {
  const dayMs = 24 * 60 * 60 * 1000;
  const dateUTC = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const todayUTC = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((todayUTC - dateUTC) / dayMs);
}

export function checkTransactionDate(
  date: Date,
  backdateReason: string | null | undefined,
  options: { today?: Date; maxBackdateDays?: number } = {},
): TransactionDateCheck {
  const today = options.today ?? getAddisTodayLocalDate();
  const maxBackdateDays = options.maxBackdateDays ?? 30;
  const daysBack = daysBetween(today, date);

  if (daysBack < 0) return { ok: false, error: "future" };
  if (daysBack === 0) return { ok: true };
  if (!backdateReason || backdateReason.trim() === "") {
    return { ok: false, error: "reason_required", daysBack };
  }
  if (daysBack > maxBackdateDays) return { ok: false, error: "too_far_back", daysBack };
  return { ok: true };
}
