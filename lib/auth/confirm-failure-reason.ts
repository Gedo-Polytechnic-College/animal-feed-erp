/**
 * verifyOtp's error for an expired or already-used email link never
 * identifies which account the token belonged to (GoTrue does this
 * deliberately, to avoid leaking account existence) -- so the audit
 * row this backs can only record the failure's reason code, never the
 * token itself or who it was for. GoTrue currently collapses "expired"
 * and "already used" into the same otp_expired code; this just passes
 * whatever code the server actually returned through unchanged, so a
 * future GoTrue version that does distinguish them is reflected here
 * automatically.
 */
export function confirmFailureReason(error: { code?: string } | null): string {
  return error?.code ?? "unknown_error";
}
