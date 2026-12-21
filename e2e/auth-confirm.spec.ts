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
 * "otp_expired" and the change never applied. Supabase's own
 * troubleshooting docs name email prefetching/link-scanning as the most
 * common cause -- a scanner's automatic GET silently consumes the
 * one-time token before the real click. Fixed by making this route a
 * two-step confirmation: GET only renders a page with a "Confirm"
 * button (ConfirmForm) and never calls verifyOtp; only clicking the
 * button (confirmEmailLink, a POST under the hood) does. page.goto
 * below is a genuine top-level browser navigation, same as a prefetcher
 * or a real click would make, proving the GET alone does not consume
 * the token: the suite below navigates once, confirms the page is
 * still showing (not yet verified), and only then clicks Confirm.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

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

test("a signed-out visitor with a real email-change link lands on /profile with the email actually changed", async ({
  page,
  context,
}) => {
  await context.clearCookies();

  // e2e_production is also used by other cross-cutting specs in this
  // same project (playwright.config.ts's comment on shared state) --
  // restore its original email/profile fields afterward so this test
  // doesn't leave the account mutated for whatever runs next.
  const originalEmail = "e2e_production@placeholder.animal-feed-erp.local";
  const newEmail = "e2e-new-address@placeholder.animal-feed-erp.local";

  const { data, error } = await admin().auth.admin.generateLink({
    type: "email_change_new",
    email: originalEmail,
    newEmail,
  });
  if (error || !data.properties?.hashed_token) {
    throw error ?? new Error("generateLink did not return a hashed_token");
  }
  const userId = data.user.id;

  try {
    await page.goto(`/auth/confirm?token_hash=${data.properties.hashed_token}&type=email_change&next=/profile`);
    await page.getByRole("button", { name: t("buttonsAndActions.confirm"), exact: true }).click();
    // confirmEmailLink's redirect() lands via a client-side transition, not
    // a full browser navigation -- page.waitForURL() defaults to waiting for
    // a "load" event, which a client-side transition never fires, so it
    // times out unreliably (passed once, then hung). expect(...).toHaveURL
    // polls page.url() directly instead, same as the recovery test above.
    try {
      await expect(page).not.toHaveURL(/\/auth\/confirm/);
    } catch (e) {
      // Diagnostic for the intermittent otp_expired-shaped failure found
      // 2026-12-21 even with double_confirm_changes = false and no
      // concurrent sign-in to race -- confirmEmailLink (lib/auth/actions.ts)
      // already writes the real verifyOtp error code here on failure, so
      // surface it instead of just letting the URL-timeout error speak.
      // First attempt at this (now fixed) ignored the query's own `error`
      // and only logged `data`, which is null on a failed query too --
      // indistinguishable from "no matching row". Logging both this time,
      // plus the page's own visible text, in case verifyOtp's error never
      // even reached the audit_log insert.
      const { data: failures, error: queryError } = await admin()
        .from("audit_log")
        .select("reason, after, occurred_at")
        .eq("action", "auth_link_confirm_failed")
        .order("occurred_at", { ascending: false })
        .limit(3);
      console.error(
        "auth-confirm email-change diagnostics:",
        JSON.stringify({ failures, queryError, pageUrl: page.url(), bodyText: await page.locator("body").innerText() }),
      );
      throw e;
    }

    // Found 2026-12-21: this reliably failed with otp_expired until
    // supabase/config.jsonc's auth.email.double_confirm_changes was set
    // to false (ci/supabase-config-parity), matching the real project's
    // required dashboard setting -- docs/DEPLOYMENT.md (step 3) and
    // lib/profile/actions.ts. Confirms that fix, not just that the
    // destination is well-formed.
    expect(page.url()).toBe(`${SITE_URL}/profile`);

    const { data: profile } = await admin().from("profiles").select("email, email_status").eq("id", userId).single();
    expect(profile?.email).toBe(newEmail);
    expect(profile?.email_status).toBe("real");
  } finally {
    await admin().auth.admin.updateUserById(userId, { email: originalEmail, email_confirm: true });
    await admin().from("profiles").update({ email: originalEmail, email_status: "placeholder" }).eq("id", userId);
  }
});
