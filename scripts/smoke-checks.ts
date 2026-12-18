/**
 * Pure checks for scripts/smoke-deploy.ts, pulled out so they're
 * unit-testable without a real HTTP request.
 */

/** A protected page must bounce an unauthenticated visitor to /sign-in. */
export function redirectsToSignIn(status: number, location: string | null): boolean {
  return status >= 300 && status < 400 && !!location && location.includes("/sign-in");
}

/**
 * /health must return exactly `{ status: "ok", version: "<non-empty>" }` --
 * nothing else. An extra field, even an innocuously-named one, fails this
 * on purpose: the whole point is that nothing beyond status/version is
 * ever added to this public response.
 */
export function isHealthyResponse(status: number, body: unknown): boolean {
  if (status !== 200 || typeof body !== "object" || body === null) return false;
  const keys = Object.keys(body).sort();
  if (keys.join(",") !== "status,version") return false;
  const b = body as Record<string, unknown>;
  return b.status === "ok" && typeof b.version === "string" && b.version.length > 0;
}

const SECRET_LIKE_PATTERNS = [
  /\bsupabase\b/i,
  /\.supabase\.co\b/i,
  /service[_-]?role/i,
  /anon[_-]?key/i,
  /\bkey\b/i,
  /\bpassword\b/i,
  /\bsecret\b/i,
  /postgres(ql)?:\/\//i,
];

/** Defense in depth, on top of isHealthyResponse's exact-shape check. */
export function containsLikelySecret(rawResponseText: string): boolean {
  return SECRET_LIKE_PATTERNS.some((pattern) => pattern.test(rawResponseText));
}
