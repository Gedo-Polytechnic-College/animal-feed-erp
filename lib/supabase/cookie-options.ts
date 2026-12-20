/**
 * @supabase/ssr's own DEFAULT_COOKIE_OPTIONS sets no `secure` flag at all
 * (confirmed by reading its source), so auth cookies are never marked
 * Secure unless a caller explicitly passes `cookieOptions.secure`. Render
 * (and every other host considered) always serves production over HTTPS,
 * so production can safely require it; dev (plain HTTP on localhost or a
 * LAN phone, see next.config.ts's
 * allowedDevOrigins) cannot.
 *
 * Pulled out of server.ts/client.ts so it's unit-testable without
 * `server-only` or a browser client.
 */
export function supabaseCookieOptions(): { secure: boolean } {
  return { secure: process.env.NODE_ENV === "production" };
}
