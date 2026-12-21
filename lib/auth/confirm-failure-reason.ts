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
 *
 * "no_user_no_error" is its own code, not folded into "unknown_error":
 * found 2026-12-21 diagnosing a real production failure, @supabase/
 * auth-js's own _sessionResponse xform documents that /verify can
 * return `{ msg, code }` with no user and no session and NO error at
 * all ("e.g. secure email_change first-confirmation") -- a
 * success-shaped response this app's own `!data.user` check used to
 * treat identically to a real GoTrue error. Keeping the two codes
 * distinct in the audit log is what made that visible in the first
 * place.
 */
export function confirmFailureReason(error: { code?: string } | null): string {
  if (!error) return "no_user_no_error";
  return error.code ?? "unknown_error";
}

interface RawAuthError {
  name?: string;
  status?: number;
  code?: string;
  message?: string;
}

const MAX_MESSAGE_LENGTH = 300;

/**
 * Everything about the verifyOtp error worth auditing, sanitized for
 * storage: truncated, and with anything shaped like an email address
 * redacted in case a future GoTrue version ever echoes one back in its
 * message text. Never includes the token -- it was never passed in.
 */
export function describeConfirmError(error: RawAuthError | null): Record<string, unknown> {
  if (!error) return {};
  return {
    error_name: error.name?.slice(0, 100),
    error_status: error.status,
    error_code: error.code,
    error_message: error.message
      ? error.message.replace(/[^\s@]+@[^\s@]+/g, "[redacted]").slice(0, MAX_MESSAGE_LENGTH)
      : undefined,
  };
}
