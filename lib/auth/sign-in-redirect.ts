/** SH-01 -> SH-03: where a just-authenticated user lands, per C42. */
export function resolveSignInRedirect(mustChangePassword: boolean): string {
  return mustChangePassword ? "/reset-password?forced=1" : "/dashboard";
}
