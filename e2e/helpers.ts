import type { Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Fills #identifier/#password on /sign-in and submits. */
export async function submitSignIn(page: Page, identifier: string, password: string) {
  await page.goto("/sign-in");
  await page.locator("#identifier").fill(identifier);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: /sign in|log in/i }).click();
}

/**
 * Signs in, and if the account is forced to change its password
 * (redirected to /reset-password?forced=1), completes that with
 * newPassword and lands on /dashboard. Returns the password now active
 * for this account (newPassword if a change happened, otherwise the
 * password passed in) -- use this as the password for any later
 * sign-in in the same spec file.
 *
 * Race-safe across spec files: every e2e_* account is shared by at
 * most two files (its own role spec, and e2e/cross-cutting.spec.ts),
 * both targeting the SAME role for the SAME account, running in
 * different workers with no ordering guarantee. Whichever file's
 * sign-in runs first consumes the global-setup-issued original
 * password and the forced change; the other file's first attempt with
 * the original password will then fail with the app's generic
 * "incorrect username/email or password" error (never a more specific
 * one, so this can't be confused with a real auth bug) -- in that case
 * this retries once with newPassword directly (which both files
 * compute identically via testPassword(role), so it is already the
 * active password) and expects to land straight on /dashboard.
 */
export async function signInHandlingForcedChange(
  page: Page,
  identifier: string,
  password: string,
  newPassword: string,
): Promise<string> {
  await submitSignIn(page, identifier, password);

  const outcome = await Promise.race([
    page.waitForURL(/\/(dashboard|reset-password)/).then(() => "nav" as const),
    page
      .getByText(/incorrect username\/email or password/i)
      .waitFor({ state: "visible" })
      .then(() => "error" as const),
  ]);

  if (outcome === "error") {
    // Another spec file already consumed the forced change for this
    // account; sign in with the password it was changed to instead.
    await submitSignIn(page, identifier, newPassword);
    await page.waitForURL("**/dashboard");
    return newPassword;
  }

  if (page.url().includes("/reset-password")) {
    await page.locator("#password").fill(newPassword);
    await page.locator("#confirmPassword").fill(newPassword);
    await page.getByRole("button", { name: /save/i }).click();
    await page.waitForURL("**/dashboard");
    return newPassword;
  }
  return password;
}

/** A policy-satisfying password distinct from the generated temporary one, used only within the e2e run. */
export function testPassword(role: string): string {
  return `E2e-${role}-Pass1`;
}

/**
 * Signs in a plain supabase-js client (no browser) to an e2e_* account
 * purely to call a real RPC as test setup under a real session --
 * never used to drive any UI as that role. Race-safe the same way as
 * signInHandlingForcedChange: found by running the suite that a
 * different spec file can rotate this same account's password (via its
 * own forced password change) between this call being written and it
 * actually running, so the original env password alone is not
 * reliable -- this tries it first and falls back to testPassword(role)
 * on "Invalid login credentials".
 */
export async function signInAnonAccountRaceSafe(
  client: SupabaseClient,
  username: string,
  role: string,
  originalPassword: string,
): Promise<void> {
  const email = `${username}@placeholder.animal-feed-erp.local`;
  const { error } = await client.auth.signInWithPassword({ email, password: originalPassword });
  if (error) {
    const { error: retryError } = await client.auth.signInWithPassword({
      email,
      password: testPassword(role),
    });
    if (retryError) throw retryError;
  }
}
