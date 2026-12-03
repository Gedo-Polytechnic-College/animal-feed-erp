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
