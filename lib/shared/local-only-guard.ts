/**
 * True only for a localhost/127.0.0.1 URL -- the disposable local/CI
 * Supabase stack. An allowlist, not a denylist of known dev/production
 * refs: anything that isn't explicitly localhost is refused, including
 * the dev project, a hypothetical production project, and any other
 * *.supabase.co project nobody has named yet. Used to gate e2e account
 * creation/reset (scripts/e2e-seed-accounts.ts, e2e/global-setup.ts) so
 * those can never run against a real project, by construction.
 */
export function isLocalOnlyUrl(url: string | undefined): boolean {
  if (!url) return false;
  let hostname: string;
  try {
    hostname = new URL(url).hostname;
  } catch {
    return false;
  }
  return hostname === "localhost" || hostname === "127.0.0.1";
}
