import { createHmac, timingSafeEqual } from "node:crypto";
import { supabaseCookieOptions } from "@/lib/supabase/cookie-options";

/**
 * SH-17 server-side enforcement (2026-12-21 audit, item 1): the
 * `last_activity` cookie carries a plain timestamp, so it must be signed
 * -- otherwise a visitor could hold a session open indefinitely by
 * simply rewriting the cookie's timestamp on every request, defeating
 * the whole point of a server-enforced idle timeout. HMAC-SHA256 over
 * the timestamp with a server-only secret (`IDLE_COOKIE_SECRET`, see
 * docs/DEPLOYMENT.md for how to generate and set it); `timingSafeEqual`
 * avoids leaking the signature byte-by-byte through response timing.
 *
 * Pulled out of proxy.ts so it's unit-testable without a request/response.
 */

const SEPARATOR = ".";

/**
 * Must be set the moment ANY fresh session is established (signIn(),
 * app/auth/confirm/route.ts's verifyOtp) -- not lazily on the first
 * authenticated page load. Found the hard way: proxy.ts treats a
 * missing cookie as expired (fail closed, by design -- it must not be
 * possible to dodge the timer by just deleting the cookie), which also
 * means a brand-new session's very first request, before anything had
 * ever set this cookie, was being signed straight back out. Setting it
 * at the exact moment the session starts closes that gap without
 * weakening the fail-closed check for cookies missing afterward.
 */
export const IDLE_ACTIVITY_COOKIE = "last_activity";

/** Shared shape for every call site that needs to set the cookie
 * (proxy.ts via response.cookies.set, a Server Action via
 * cookies().set, a Route Handler via NextResponse.cookies.set) --
 * each just spreads `.options` into whichever cookie API it has. */
export function idleActivityCookie(
  secret: string,
  now: number = Date.now(),
): { name: string; value: string; options: { secure: boolean; httpOnly: boolean; sameSite: "lax"; path: string } } {
  return {
    name: IDLE_ACTIVITY_COOKIE,
    value: createIdleCookieValue(now, secret),
    options: { ...supabaseCookieOptions(), sameSite: "lax", path: "/" },
  };
}

function sign(timestampMs: string, secret: string): string {
  return createHmac("sha256", secret).update(timestampMs).digest("hex");
}

export function createIdleCookieValue(timestampMs: number, secret: string): string {
  const stamp = String(timestampMs);
  return `${stamp}${SEPARATOR}${sign(stamp, secret)}`;
}

/**
 * Returns the signed-in timestamp (ms) if `value` is a well-formed,
 * correctly signed cookie value, or null for anything else -- missing,
 * malformed, or tampered alike. Never throws.
 */
export function verifyIdleCookieValue(value: string | undefined | null, secret: string): number | null {
  if (!value) return null;
  const separatorIndex = value.indexOf(SEPARATOR);
  if (separatorIndex === -1) return null;

  const stamp = value.slice(0, separatorIndex);
  const signature = value.slice(separatorIndex + 1);
  if (!/^\d+$/.test(stamp) || signature.length === 0) return null;

  const expected = sign(stamp, secret);
  const expectedBuf = Buffer.from(expected, "hex");
  const actualBuf = Buffer.from(signature, "hex");
  if (expectedBuf.length !== actualBuf.length || !timingSafeEqual(expectedBuf, actualBuf)) {
    return null;
  }

  return Number(stamp);
}

/** True when there is no valid last-activity timestamp, or it is older
 * than `idleTimeoutMinutes`. A missing/tampered cookie counts as expired
 * (fail closed), not as "never idle". */
export function isIdleExpired(lastActivityMs: number | null, nowMs: number, idleTimeoutMinutes: number): boolean {
  if (lastActivityMs === null) return true;
  return nowMs - lastActivityMs > idleTimeoutMinutes * 60_000;
}
