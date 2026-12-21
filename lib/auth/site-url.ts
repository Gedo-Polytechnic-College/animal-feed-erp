import type { NextRequest } from "next/server";

/**
 * Resolves the public, browser-facing base URL for building an absolute
 * redirect server-side. NEXT_PUBLIC_SITE_URL (set on every real
 * deployment -- docs/DEPLOYMENT.md) always wins: behind a reverse proxy
 * (Render terminates TLS and forwards to this process over plain HTTP),
 * the raw request this process receives does not necessarily reflect
 * the public URL the browser is actually talking to. One observed
 * failure on Render: a plain `new URL(request.url).origin` resolved to
 * an opaque origin whose .origin is literally the string "null",
 * producing a redirect Location the browser reported as "null is
 * unreachable" (app/auth/confirm/route.ts, found 2026-12-21).
 *
 * Falls back to x-forwarded-host/proto, then to request.nextUrl.origin
 * (NextRequest's own forwarding-aware resolution -- the same mechanism
 * proxy.ts already relies on for its redirects) only when
 * NEXT_PUBLIC_SITE_URL is unset, e.g. local dev.
 */
export function resolveBaseUrl(request: NextRequest): string {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (siteUrl) return siteUrl;

  const forwardedHost = request.headers.get("x-forwarded-host");
  if (forwardedHost) {
    const forwardedProto = request.headers.get("x-forwarded-proto") ?? "https";
    return `${forwardedProto}://${forwardedHost}`;
  }

  return request.nextUrl.origin;
}
