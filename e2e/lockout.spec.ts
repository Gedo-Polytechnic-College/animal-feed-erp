/**
 * Lockout test: 3 wrong passwords locks the account for the configured
 * number of minutes (sign_in.max_failed_attempts / sign_in.lockout_minutes,
 * seeded defaults 3 / 30 -- read live from the dev DB rather than
 * hardcoded, in case they've been changed). Runs only against the
 * disposable e2e_lockout_throwaway account -- never a real one, and
 * never any of the 5 role e2e accounts other specs depend on.
 */
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { submitSignIn } from "./helpers";

const DEV_PROJECT_REF = "ipycqsamyzfhtiwdcrfh";

test("lockout: 3 wrong passwords locks the account for the configured number of minutes", async ({ page }) => {
  const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const projectRef = new URL(SUPABASE_URL).hostname.split(".")[0];
  expect(projectRef).toBe(DEV_PROJECT_REF);

  const admin = createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: settingsRows } = await admin
    .from("settings")
    .select("key, value")
    .in("key", ["sign_in.max_failed_attempts", "sign_in.lockout_minutes"]);
  const byKey = new Map(settingsRows?.map((r) => [r.key, r.value]) ?? []);
  const maxAttempts = Number(byKey.get("sign_in.max_failed_attempts") ?? 3);
  const lockoutMinutes = Number(byKey.get("sign_in.lockout_minutes") ?? 30);

  const correctPassword = process.env.E2E_LOCKOUT_PASSWORD!;
  const wrongPassword = "definitely-not-the-password-1";

  // Attempts 1..maxAttempts-1: generic wrong-password error, account still open.
  for (let i = 0; i < maxAttempts - 1; i++) {
    await submitSignIn(page, "e2e_lockout_throwaway", wrongPassword);
    await expect(page.getByText(/incorrect username\/email or password/i)).toBeVisible();
  }

  // The maxAttempts-th wrong attempt crosses the threshold and locks the account now.
  await submitSignIn(page, "e2e_lockout_throwaway", wrongPassword);
  await expect(page.getByText(new RegExp(`now locked for ${lockoutMinutes} minutes`, "i"))).toBeVisible();

  // Even the correct password is rejected while locked.
  await submitSignIn(page, "e2e_lockout_throwaway", correctPassword);
  await expect(page.getByText(/this account is locked until/i)).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in/);
});
