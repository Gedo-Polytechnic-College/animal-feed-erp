/**
 * Cross-cutting checks applied to every role: EN/AO switch, sign out,
 * and (for the 4 non-main_admin roles) that a role cannot open another
 * role's pages by URL. main_admin is skipped for the last check: per
 * lib/auth/route-guard.ts's canAccessPath(), main_admin may access
 * every path by design -- that's not a bug to test against.
 *
 * Race-safe against each role's own spec file: see the comment on
 * signInHandlingForcedChange in e2e/helpers.ts.
 */
import { test, expect } from "@playwright/test";
import { signInHandlingForcedChange, testPassword } from "./helpers";

const ROLES = [
  { username: "e2e_seller", role: "seller", passwordKey: "seller", envVar: "E2E_SELLER_PASSWORD", otherRolePath: "/main-management/users" },
  { username: "e2e_production", role: "production", passwordKey: "production", envVar: "E2E_PRODUCTION_PASSWORD", otherRolePath: "/sales/new" },
  { username: "e2e_formula", role: "formula", passwordKey: "formula", envVar: "E2E_FORMULA_PASSWORD", otherRolePath: "/production/batches" },
  { username: "e2e_management", role: "management", passwordKey: "management", envVar: "E2E_MANAGEMENT_PASSWORD", otherRolePath: "/formulas/builder" },
  // role is "main_admin" (matches the real DB role value, used in test
  // titles below), but testPassword's key must match what
  // main-admin.spec.ts itself computes with -- found by running the
  // suite: that file calls testPassword("mainadmin") (no underscore)
  // everywhere, so testPassword(r.role) here was computing a different
  // string and this test could never sign in with the password
  // main-admin.spec.ts had actually left the account at.
  { username: "e2e_mainadmin", role: "main_admin", passwordKey: "mainadmin", envVar: "E2E_MAINADMIN_PASSWORD", otherRolePath: null },
];

for (const r of ROLES) {
  test.describe(`Cross-cutting: ${r.role}`, () => {
    test(`${r.role}: sign in, switch EN/AO, sign out`, async ({ page }) => {
      const password = process.env[r.envVar]!;
      await signInHandlingForcedChange(page, r.username, password, testPassword(r.passwordKey));
      await expect(page).toHaveURL(/\/dashboard/);

      // EN -> AO: the dashboard heading's translated text changes.
      await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
      await page.getByRole("button", { name: "AO", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Daashboordii" })).toBeVisible();
      // AO -> EN, back to the default for any later test run. Found by
      // running the suite: switching language re-renders from the
      // server (next-intl), which can take longer than the default 5s
      // under `next dev` -- a longer timeout here, not a different
      // wait strategy, since the EN -> AO switch above needs no such
      // allowance and this is the same action in reverse.
      await page.getByRole("button", { name: "EN", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible({ timeout: 15_000 });

      // Sign out via the avatar dropdown. Found by running the suite:
      // the EN/AO language buttons are also 2 uppercase characters, so a
      // hasText-based filter for the avatar's initials matched "EN"
      // first (it comes first in the DOM) and never opened the menu --
      // clicking that again (already active) is a no-op, so "Sign out"
      // then timed out waiting for a menu that never opened. Radix adds
      // aria-haspopup="menu" to its DropdownMenuTrigger
      // (components/app-shell/topbar.tsx), but so does Next.js dev
      // mode's own "Open Next.js Dev Tools" button -- scope to the
      // header, which only the real avatar trigger is in.
      await page.locator('header button[aria-haspopup="menu"]').click();
      await page.getByText("Sign out").click();
      await expect(page).toHaveURL(/\/sign-in/);
    });

    if (r.otherRolePath) {
      test(`${r.role}: cannot open another role's page directly`, async ({ page }) => {
        const password = process.env[r.envVar]!;
        await signInHandlingForcedChange(page, r.username, password, testPassword(r.passwordKey));
        // Found by investigating an intermittent failure (both observed
        // occurrences landed on /sign-in, never on the other role's own
        // page -- an under-, never an over-privileged outcome, so not an
        // access-control leak): signInHandlingForcedChange only waits
        // for the dashboard/reset-password URL to resolve, which can
        // happen before the sign-in server action's Set-Cookie has
        // actually been written by the browser. Waiting for a real,
        // authenticated render (the dashboard heading, same signal the
        // sibling "sign in" test already asserts) before navigating
        // again guarantees the auth cookie is in place for proxy.ts's
        // next request. A longer timeout here, not a different wait
        // strategy: re-running this same fix in CI, the first attempt
        // still occasionally timed out waiting on this very heading
        // (never on the URL check after it), confirming a plain slow
        // first render under CI load rather than a cookie race -- same
        // allowance the EN/AO switch above already needs for the same
        // reason.
        await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible({ timeout: 15_000 });
        await page.goto(r.otherRolePath!);
        await expect(page).toHaveURL(/\/access-denied/);
      });
    }
  });
}
