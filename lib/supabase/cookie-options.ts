/**
 * @supabase/ssr's own DEFAULT_COOKIE_OPTIONS sets no `secure` flag at all
 * (confirmed by reading its source), so auth cookies are never marked
 * Secure unless a caller explicitly passes `cookieOptions.secure`. Render
 * (and every other host considered) always serves production over HTTPS,
 * so production can safely require it; dev (plain HTTP on localhost or a
 * LAN phone, see next.config.ts's
 * allowedDevOrigins) cannot.
 *
 * httpOnly is forced true unconditionally: this app has no browser
 * Supabase client (the one that would need to read the session cookie
 * from page JS was confirmed unused and deleted, 2026-12-21 audit) --
 * every page goes through server.ts/proxy.ts, which only need the
 * cookie readable by the Node process. Keeping it off page JS shrinks
 * the blast radius of any future XSS to whatever the DOM already exposes.
 *
 * Pulled out of server.ts/proxy.ts so it's unit-testable without
 * `server-only`.
 */
export function supabaseCookieOptions(): { secure: boolean; httpOnly: boolean } {
  return { secure: process.env.NODE_ENV === "production", httpOnly: true };
}
