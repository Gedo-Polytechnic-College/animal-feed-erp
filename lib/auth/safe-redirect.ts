/**
 * app/auth/confirm/route.ts: next comes from a query string an attacker
 * could craft (a malicious password-reset or email-change link sent to a
 * victim), so it must never become an open redirect. Allowlisted exactly
 * -- the three destinations this app's own email templates/actions ever
 * set (recovery -> /reset-password, email change -> /profile, no next ->
 * /) -- rather than a same-origin-looking heuristic that a crafted value
 * like "/\evil.com" or "//evil.com" could slip past.
 */
const ALLOWED_CONFIRM_REDIRECTS = ["/", "/reset-password", "/profile"] as const;
const DEFAULT_CONFIRM_REDIRECT = "/dashboard";

export function resolveConfirmRedirect(next: string | null): string {
  if (next && (ALLOWED_CONFIRM_REDIRECTS as readonly string[]).includes(next)) {
    return next;
  }
  return DEFAULT_CONFIRM_REDIRECT;
}
