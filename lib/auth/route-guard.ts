import { canAccessPath } from "@/components/app-shell/nav-config";
import type { UserRole } from "@/lib/supabase/types";

const PRE_AUTH_ONLY_PATHS = ["/sign-in", "/forgot-password"];
const RESET_PASSWORD_PATH = "/reset-password";
// Reachable by anyone, signed in or not -- uptime monitors and the deploy
// smoke test (scripts/smoke-deploy.ts) hit this with no session at all.
const ALWAYS_PUBLIC_PATHS = ["/health"];

function matches(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}

export interface RouteGuardInput {
  pathname: string;
  authenticated: boolean;
  /** Only meaningful when authenticated and the profile was found. */
  role?: UserRole;
  mustChangePassword?: boolean;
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
