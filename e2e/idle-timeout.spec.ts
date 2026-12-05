/**
 * Idle timeout (SH-17): the forced sign-out dialog appears after
 * session.idle_timeout_minutes of inactivity. idleTimeoutMinutes is
 * read server-side once per page load (app/(app)/layout.tsx ->
 * AppShell), so to test it without a real multi-minute wait this
 * temporarily sets the setting to a few seconds, signs in fresh (so
 * the new value is the one baked into that page load), waits past it,
 * and restores the original value in `finally` -- even on failure.
 *
 * This briefly affects a SHARED app setting on the dev project. Keep
 * this file running alone (e.g. `npx playwright test e2e/idle-timeout.spec.ts`),
 * not inside the same parallel run as the other specs: another spec's
 * page could see the shortened timeout for the few seconds this test
 * runs and show an unrelated, unexpected idle dialog.
 */
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { signInHandlingForcedChange, testPassword } from "./helpers";

const DEV_PROJECT_REF = "ipycqsamyzfhtiwdcrfh";
const SHORT_TIMEOUT_MINUTES = 0.05; // ~3 seconds

test("idle timeout shows the forced sign-out dialog after inactivity", async ({ page }) => {
  const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const projectRef = new URL(SUPABASE_URL).hostname.split(".")[0];
  expect(projectRef).toBe(DEV_PROJECT_REF);

  const admin = createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: row, error } = await admin
    .from("settings")
    .select("value")
    .eq("key", "session.idle_timeout_minutes")
    .single();
  if (error || !row) throw error ?? new Error("session.idle_timeout_minutes setting not found");
  const originalValue = row.value;

  try {
    await admin.from("settings").update({ value: SHORT_TIMEOUT_MINUTES }).eq("key", "session.idle_timeout_minutes");

    // Fresh sign-in so this page load picks up the shortened timeout.
    // Race-safe (see helpers.ts) regardless of whether management.spec.ts
    // has already consumed this account's forced password change.
    await signInHandlingForcedChange(page, "e2e_management", process.env.E2E_MANAGEMENT_PASSWORD!, testPassword("management"));

    // Wait past the shortened timeout without any page interaction.
    await page.waitForTimeout(SHORT_TIMEOUT_MINUTES * 60_000 + 2000);

    await expect(page.getByText("Session expired")).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in again" })).toBeVisible();
  } finally {
    await admin.from("settings").update({ value: originalValue }).eq("key", "session.idle_timeout_minutes");
  }
});
