import { createHmac, timingSafeEqual } from "node:crypto";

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
