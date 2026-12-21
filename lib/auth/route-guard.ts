import { canAccessPath } from "@/components/app-shell/nav-config";
import type { UserRole } from "@/lib/supabase/types";

const PRE_AUTH_ONLY_PATHS = ["/sign-in", "/forgot-password"];
const RESET_PASSWORD_PATH = "/reset-password";
// Reachable by anyone, signed in or not, and exempt from the idle-
// timeout check below. /health: uptime monitors and the deploy smoke
// test (scripts/smoke-deploy.ts) hit this with no session at all.
// /auth/confirm: a recovery/email-change link is typically opened by a
// visitor with NO session yet (that is the whole point of the link) --
// the old logic here would have redirected any unauthenticated visit to
// /sign-in before app/auth/confirm/page.tsx (then route.ts) ever ran
// verifyOtp, which would have broken every such link (found and fixed
// 2026-12-21 while adding the idle-timeout check, which raised the same
// question for a visitor who DOES have a session: that link must not
// idle-sign-out them mid-confirmation either).
const ALWAYS_PUBLIC_PATHS = ["/health", "/auth/confirm"];

function matches(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}

export interface RouteGuardInput {
  pathname: string;
  authenticated: boolean;
  /** Only meaningful when authenticated and the profile was found. */
  role?: UserRole;
  mustChangePassword?: boolean;
  /** SH-17 server-side enforcement: true when `authenticated` but the
   * signed last-activity cookie is missing, tampered, or older than
   * `session.idle_timeout_minutes`. Ignored when `authenticated` is
   * false -- there is no session to expire. */
  idleExpired?: boolean;
}

/**
 * The single source of truth for proxy.ts's routing decisions, kept as
 * a pure function so it's unit-testable without a request/response or a
 * database. Returns the path to redirect to, or null to let the request
 * through.
 *
 * Found by a real bug: the original inline version in proxy.ts bounced
 * *any* authenticated user away from /reset-password straight back to
 * /dashboard, which silently defeated C42's forced password change --
 * a user who just signed in with a temporary credential is, by
 * definition, already authenticated by the time they reach that page.
 */
export function resolveRouteGuardRedirect(input: RouteGuardInput): string | null {
  if (ALWAYS_PUBLIC_PATHS.some((p) => matches(input.pathname, p))) return null;

  const isPreAuthOnlyPath = PRE_AUTH_ONLY_PATHS.some((p) => matches(input.pathname, p));
  const isResetPasswordPath = matches(input.pathname, RESET_PASSWORD_PATH);

  if (!input.authenticated) {
    if (isPreAuthOnlyPath || isResetPasswordPath) return null;
    return "/sign-in";
  }

  // Checked before everything else below: an idle-expired session is,
  // for routing purposes, no session at all -- proxy.ts signs the user
  // out in the same request, so this must win over mustChangePassword
  // and role checks, not just sit alongside them.
  if (input.idleExpired) {
    return "/sign-in?idle=1";
  }

  if (isPreAuthOnlyPath) {
    return "/dashboard";
  }

  // C42: a forced password change blocks every other page until it's
  // done -- not just "the forced page happens to be reachable".
  if (input.mustChangePassword && !isResetPasswordPath) {
    return "/reset-password?forced=1";
  }

  if (!isResetPasswordPath && input.role && !canAccessPath(input.role, input.pathname)) {
    return "/access-denied";
  }

  return null;
}
