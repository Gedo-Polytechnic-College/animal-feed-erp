/**
 * Regression for a real bug found and fixed 2026-12-21 while adding the
 * server-side idle timeout (lib/auth/route-guard.ts): the route guard
 * used to redirect ANY unauthenticated visit straight to /sign-in
 * before app/auth/confirm ever ran -- which would have broken every
 * password-recovery and email-change link, since the whole point of
 * such a link is that the visitor has no session yet.
 *
 * Also a regression for a second real bug, found 2026-12-21 on Render:
 * the handler used to build its redirect from `new URL(request.url).origin`,
 * which behind Render's reverse proxy resolved to an opaque origin whose
 * .origin is literally the string "null" -- the browser reported "null is
 * unreachable". Fixed by building every redirect from NEXT_PUBLIC_SITE_URL
 * (lib/auth/site-url.ts's resolveBaseUrl, still used by any other server
 * Route Handler that needs an absolute redirect -- this route's own
 * redirects are now relative, via confirmEmailLink's redirect(), which
 * sidesteps the origin problem by construction).
 *
 * Also a regression for a third real bug, reported 2026-12-21 on Render:
 * Main Admin's real click on a real email-change link failed with
 * "This link has expired or was already used", and the earlier
 * admin.generateLink()-based test in this file could not reproduce it --
 * that call bypasses both the real email template and the real client
 * SDK code path (supabase.auth.updateUser()) a real user's browser runs.
 * The tests below instead drive the REAL self-service flows (Profile
 * page email change, /forgot-password) and read the REAL email via
 * Inbucket (e2e/mail-catcher.ts), deliberately WITHOUT clearing cookies
 * for the email-change case -- Main Admin had not signed out when they
 * clicked their own link, and that turned out to matter: see
 * lib/auth/actions.ts's completeOtpVerification for the real cause this
 * found (@supabase/auth-js's own _sessionResponse xform documents that
 * /verify can return no error, no user and no session at all for a
 * successful confirmation).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { signInHandlingForcedChange, submitSignIn, testPassword } from "./helpers";
import { readLatestAuthEmail } from "./mail-catcher";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL;
if (!SITE_URL) {
  throw new Error("NEXT_PUBLIC_SITE_URL must be set for this spec (see playwright.config.ts's webServer env).");
}

const enMessages: Record<string, unknown> = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../messages/en.json"), "utf8"),
);
function t(key: string): string {
  const [ns, name] = key.split(".");
  return (enMessages[ns] as Record<string, string>)[name];
}

function admin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function getProfileId(username: string): Promise<string> {
  const { data, error } = await admin().from("profiles").select("id").eq("username", username).single();
  if (error || !data) throw error ?? new Error(`No profile for username ${username}`);
  return data.id;
}

test("a signed-out visitor with a real recovery link: GET only renders, clicking Confirm verifies", async ({
  page,
  context,
}) => {
  await context.clearCookies();

  const email = "e2e_seller@placeholder.animal-feed-erp.local";
  const { data, error } = await admin().auth.admin.generateLink({ type: "recovery", email });
  if (error || !data.properties?.hashed_token) {
    throw error ?? new Error("generateLink did not return a hashed_token");
  }

  await page.goto(`/auth/confirm?token_hash=${data.properties.hashed_token}&type=recovery`);

  // The GET alone must not have verified anything yet: still on
  // /auth/confirm, showing the Confirm button, not redirected anywhere
  // (the old route-guard bug's symptom was landing on a bare /sign-in
  // before the handler ever ran).
  await expect(page).toHaveURL(/\/auth\/confirm/);
  const confirmButton = page.getByRole("button", { name: t("buttonsAndActions.confirm"), exact: true });
  await expect(confirmButton).toBeVisible();

  await confirmButton.click();

  await expect(page).not.toHaveURL(/\/sign-in$/);
  await expect(page).not.toHaveURL(/\/auth\/confirm/);

  // The old origin bug's symptom: a Location host of "null" rather than
  // a real, navigable URL. Assert the final URL is well-formed and
  // actually under the configured site URL, not merely "not /sign-in".
  expect(page.url().startsWith(SITE_URL)).toBe(true);
  expect(new URL(page.url()).host).not.toBe("null");
});

test("a signed-out visitor with no token_hash/type sees an invalid-link message, not a bare redirect", async ({
  page,
  context,
}) => {
  await context.clearCookies();

  await page.goto(`/auth/confirm`);

  await expect(page).toHaveURL(/\/auth\/confirm/);
  await expect(page.getByText(t("app.confirmLinkExpiredOrUsed"))).toBeVisible();
  await expect(page.getByRole("button", { name: t("buttonsAndActions.confirm"), exact: true })).not.toBeVisible();
});

test("real self-service email change: Profile page sends a real email, clicking Confirm while still signed in succeeds", async ({
  page,
}) => {
  // Deliberately NOT clearing cookies: this reproduces the real
  // production report exactly -- Main Admin stayed signed in (same
  // browser, same tab) between requesting the change and clicking the
  // email's link.
  const activePassword = await signInHandlingForcedChange(
    page,
    "e2e_production",
    process.env.E2E_PRODUCTION_PASSWORD!,
    testPassword("production"),
  );

  const originalEmail = "e2e_production@placeholder.animal-feed-erp.local";
  const newEmail = "e2e-new-address@placeholder.animal-feed-erp.local";
  const profileId = await getProfileId("e2e_production");

  try {
    const sentAt = new Date();
    await page.goto("/profile");
    await page.locator("#email").fill(newEmail);
    await page.locator("#currentPasswordForEmail").fill(activePassword);
    await page.getByRole("button", { name: t("buttonsAndActions.saveChanges") }).click();
    await expect(page.getByText(t("app.emailChangeConfirmationSent"))).toBeVisible();

    const { confirmLink } = await readLatestAuthEmail("e2e-new-address", sentAt);

    await page.goto(confirmLink);
    await page.getByRole("button", { name: t("buttonsAndActions.confirm"), exact: true }).click();
    await expect(page).not.toHaveURL(/\/auth\/confirm/, { timeout: 10_000 });
    expect(page.url()).toBe(`${SITE_URL}/profile`);

    const { data: profile } = await admin().from("profiles").select("email, email_status").eq("id", profileId).single();
    expect(profile?.email).toBe(newEmail);
    expect(profile?.email_status).toBe("real");
  } finally {
    await admin().auth.admin.updateUserById(profileId, { email: originalEmail, email_confirm: true });
    await admin().from("profiles").update({ email: originalEmail, email_status: "placeholder" }).eq("id", profileId);
  }
});

test("the 6-digit code fallback confirms an email change without ever opening the link", async ({ page }) => {
  const activePassword = await signInHandlingForcedChange(
    page,
    "e2e_production",
    process.env.E2E_PRODUCTION_PASSWORD!,
    testPassword("production"),
  );

  const originalEmail = "e2e_production@placeholder.animal-feed-erp.local";
  const newEmail = "e2e-new-address-code@placeholder.animal-feed-erp.local";
  const profileId = await getProfileId("e2e_production");

  try {
    const sentAt = new Date();
    await page.goto("/profile");
    await page.locator("#email").fill(newEmail);
    await page.locator("#currentPasswordForEmail").fill(activePassword);
    await page.getByRole("button", { name: t("buttonsAndActions.saveChanges") }).click();
    await expect(page.getByText(t("app.emailChangeConfirmationSent"))).toBeVisible();

    const { code } = await readLatestAuthEmail("e2e-new-address-code", sentAt);

    await page.goto("/auth/confirm?next=%2Fprofile");
    await page.getByText(t("app.confirmCodeToggle")).click();
    await page.locator("#confirmCodeType").selectOption("email_change");
    await page.locator("#confirmCodeEmail").fill(newEmail);
    await page.locator("#confirmCodeValue").fill(code);
    await page.getByRole("button", { name: t("buttonsAndActions.verifyCode") }).click();
    await expect(page).not.toHaveURL(/\/auth\/confirm/, { timeout: 10_000 });
    expect(page.url()).toBe(`${SITE_URL}/profile`);

    const { data: profile } = await admin().from("profiles").select("email, email_status").eq("id", profileId).single();
    expect(profile?.email).toBe(newEmail);
    expect(profile?.email_status).toBe("real");
  } finally {
    await admin().auth.admin.updateUserById(profileId, { email: originalEmail, email_confirm: true });
    await admin().from("profiles").update({ email: originalEmail, email_status: "placeholder" }).eq("id", profileId);
  }
});

test("real self-service password reset: /forgot-password sends a real email, Confirm -> set password -> sign in with it", async ({
  page,
  context,
}) => {
  await context.clearCookies();

  const email = "e2e_production@placeholder.animal-feed-erp.local";
  const profileId = await getProfileId("e2e_production");
  const newPassword = `${testPassword("production")}-reset`;

  try {
    const sentAt = new Date();
    await page.goto("/forgot-password");
    await page.locator("#email").fill(email);
    await page.getByRole("button", { name: t("buttonsAndActions.sendResetLink") }).click();
    await expect(page.getByText(t("messagesAndValidation.resetLinkSent"))).toBeVisible();

    const { confirmLink } = await readLatestAuthEmail("e2e_production", sentAt);

    await page.goto(confirmLink);
    await page.getByRole("button", { name: t("buttonsAndActions.confirm"), exact: true }).click();
    await expect(page).not.toHaveURL(/\/auth\/confirm/, { timeout: 10_000 });
    expect(page.url()).toBe(`${SITE_URL}/reset-password`);

    await page.locator("#password").fill(newPassword);
    await page.locator("#confirmPassword").fill(newPassword);
    await page.getByRole("button", { name: /save/i }).click();
    await page.waitForURL("**/dashboard");

    await page.context().clearCookies();
    await submitSignIn(page, "e2e_production", newPassword);
    await page.waitForURL("**/dashboard");
  } finally {
    await admin().auth.admin.updateUserById(profileId, { password: testPassword("production") });
  }
});
