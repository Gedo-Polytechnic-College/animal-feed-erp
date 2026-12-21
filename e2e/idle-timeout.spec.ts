/**
 * Idle timeout (SH-17): the forced sign-out dialog appears after
 * session.idle_timeout_minutes of inactivity (client-side, UX only), and
 * the server (proxy.ts, lib/auth/idle-session.ts) independently refuses
 * to treat the session as still signed in past the same timeout, or at
 * all once the signed last_activity cookie is tampered with -- the real
 * security boundary, since the client-side dialog is just advisory.
 * idleTimeoutMinutes is read server-side once per page load
 * (app/(app)/layout.tsx -> AppShell), so to test it without a real
 * multi-minute wait this temporarily sets the setting to a few seconds,
 * signs in fresh (so the new value is the one baked into that page
 * load), waits past it, and restores the original value in `finally`
 * -- even on failure.
 *
 * Runs against whatever Supabase stack the suite is already pointed at
 * (the local/CI disposable stack -- see e2e/global-setup.ts's
 * local-only guard, never DEV or production) -- no project-specific
 * check needed here. This briefly mutates a SHARED setting on that
 * stack, so it must run alone (scripts/run-e2e-main.ts gives it its own
 * serialized phase), never inside the same parallel run as role-specs
 * or cross-cutting: another spec's page could see the shortened timeout
 * for the few seconds this test runs and show an unrelated, unexpected
 * idle dialog.
 */
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { signInHandlingForcedChange, testPassword } from "./helpers";

const SHORT_TIMEOUT_MINUTES = 0.05; // ~3 seconds

test("idle timeout shows the forced sign-out dialog after inactivity", async ({ page }) => {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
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

    // The client dialog above is advisory only -- prove the server
    // itself now refuses the session too: a real navigation (not just
    // the dialog's own "Sign in again" button, which calls signOut()
    // directly) must land on /sign-in with the idle message, not on
    // whatever page was requested.
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/sign-in\?idle=1/);
    // The sign-in page renders app.sessionExpiredBody ("You were signed
    // out after {n} minutes without activity"), not the client dialog's
    // "Session expired" title -- a different string for a different
    // context, confirmed by reading app/(auth)/sign-in/sign-in-form.tsx.
    await expect(page.getByText(/signed out/i)).toBeVisible();
  } finally {
    await admin.from("settings").update({ value: originalValue }).eq("key", "session.idle_timeout_minutes");
  }
});

test("idle timeout: a tampered last_activity cookie is rejected immediately, not treated as fresh", async ({
  page,
  context,
}) => {
  await signInHandlingForcedChange(page, "e2e_production", process.env.E2E_PRODUCTION_PASSWORD!, testPassword("production"));
  await expect(page).toHaveURL(/\/dashboard/);

  const cookies = await context.cookies();
  const lastActivity = cookies.find((c) => c.name === "last_activity");
  expect(lastActivity, "proxy.ts should have set last_activity on an authenticated request").toBeTruthy();

  // Flip one hex character of the signature half -- same shape as
  // lib/auth/idle-session.test.ts's "rejects a tampered signature" case,
  // proven here against the real server instead of the pure function.
  const [stamp, signature] = lastActivity!.value.split(".");
  const tamperedChar = signature[0] === "0" ? "1" : "0";
  const tamperedSignature = tamperedChar + signature.slice(1);
  await context.addCookies([{ ...lastActivity!, value: `${stamp}.${tamperedSignature}` }]);

  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in\?idle=1/);
});
