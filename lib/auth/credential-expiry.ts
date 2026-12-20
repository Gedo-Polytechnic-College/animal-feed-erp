/** MM-25: whether a temporary credential's expiry has passed, as of `now`. A null expiry (no temporary credential outstanding) is never expired. */
export function isCredentialExpired(expiresAt: string | null, now: Date): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt).getTime() <= now.getTime();
}
