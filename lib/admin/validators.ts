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
 * Main Management may request an email change for a staff member, but
 * never for its own account that way -- its own change goes through the
 * self-service path (Profile page), which requires re-entering the
 * current password. Without this, main_admin could bypass that check by
 * targeting itself through the staff-facing action instead.
 */
export function canRequestStaffEmailChangeFor(callerProfileId: string, targetProfileId: string): boolean {
  return callerProfileId !== targetProfileId;
}

/** Same shape as every other email field in this app (zod's .email() rule, without importing zod here). */
export function isValidEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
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

/** scripts/admin-recover-main-admin.ts: refuses to target anything but the Main Admin role. */
export function isMainAdminRole(role: string): boolean {
  return role === "main_admin";
}

/**
 * scripts/admin-recover-main-admin.ts: for any project ref other than the
 * known DEV one, require the operator to retype the exact ref and a fixed
 * confirmation phrase -- never just a --yes flag -- before the script
 * touches anything outside DEV.
 */
export const NON_DEV_CONFIRMATION_PHRASE = "I understand this changes a non-DEV project";

export function isNonDevConfirmed(input: {
  typedRef: string;
  typedPhrase: string;
  actualRef: string;
}): boolean {
  return input.typedRef.trim() === input.actualRef && input.typedPhrase.trim() === NON_DEV_CONFIRMATION_PHRASE;
}
