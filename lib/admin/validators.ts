/**
 * Pure rules for MM-25, extracted from the server actions so they're
 * unit-testable without a database or session.
 */

/** C42: User 5 can never issue a temporary credential to their own account. */
export function canIssueCredentialTo(callerProfileId: string, targetProfileId: string): boolean {
  return callerProfileId !== targetProfileId;
}

/** Main Management cannot lock itself out by deactivating its own account. */
export function canDeactivateAccount(callerProfileId: string, targetProfileId: string): boolean {
  return callerProfileId !== targetProfileId;
}

/**
 * Phase 6 item 7: activating the auditor requires a real end date in the
 * future -- never a blank, malformed, or past one (an already-expired
 * window would just deactivate itself again at the very next sign-in,
 * section 17).
 */
export function isValidAuditorEndDate(endDateIso: string, now: Date): boolean {
  if (!endDateIso) return false;
  const end = new Date(endDateIso);
  if (Number.isNaN(end.getTime())) return false;
  return end.getTime() > now.getTime();
}

/**
 * Settings screen: VAT can only be switched on once a real, positive rate
 * is set -- a null or zero rate with vat.enabled = true would charge VAT
 * at an undefined/zero rate everywhere a price is computed.
 */
export function isValidVatConfig(enabled: boolean, ratePercent: number | null): boolean {
  if (!enabled) return true;
  return ratePercent !== null && ratePercent > 0;
}
