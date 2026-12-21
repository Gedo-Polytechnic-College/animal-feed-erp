/**
 * Regression for a real bug found and fixed 2026-12-21 while adding the
 * server-side idle timeout (lib/auth/route-guard.ts): the route guard
 * used to redirect ANY unauthenticated visit straight to /sign-in
 * before app/auth/confirm/route.ts ever ran -- which would have broken
 * every password-recovery and email-change link, since the whole point
 * of such a link is that the visitor has no session yet.
 *
 * Proves the fix with a REAL token, not just an unauthenticated hit
 * with missing params: app/auth/confirm/route.ts's own early return for
 * a missing token_hash/type also redirects to /sign-in, which would
 * look identical to the old bug's symptom. admin.generateLink mints a
 * real recovery token_hash without sending an email, so a signed-out
 * visit that reaches the handler and succeeds lands somewhere other
 * than a bare /sign-in (the handler's own redirect target, or -- if
 * must_change_password happens to be true from global-setup --
 * /reset-password?forced=1, still proxy.ts letting an AUTHENTICATED
 * request through, not blocking the unauthenticated /auth/confirm one).
 *
 * Also a regression for a second real bug, found 2026-12-21 on Render:
 * the handler used to build its redirect from `new URL(request.url).origin`,
 * which behind Render's reverse proxy resolved to an opaque origin whose
 * .origin is literally the string "null" -- the browser reported "null is
 * unreachable". Fixed by building every redirect from NEXT_PUBLIC_SITE_URL
 * (lib/auth/site-url.ts's resolveBaseUrl). page.goto below is a genuine
 * top-level browser navigation (not an API-level fetch), same as clicking
 * a real email link -- and the URL assertions below check the actual
 * resulting host, not just "didn't land on /sign-in", so a regression back
 * to a broken base URL would fail these even in an environment (like this
 * one) that isn't itself behind a reverse proxy.
 */
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL;
if (!SITE_URL) {
  throw new Error("NEXT_PUBLIC_SITE_URL must be set for this spec (see playwright.config.ts's webServer env).");
}

function admin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

test("a signed-out visitor with a real recovery link reaches /auth/confirm, not blocked at /sign-in", async ({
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

  // The old route-guard bug's symptom: redirected away before the
  // handler ever ran verifyOtp, landing on a bare /sign-in with no
  // query string.
  await expect(page).not.toHaveURL(/\/sign-in$/);

  // The old origin bug's symptom: a Location host of "null" rather than
  // a real, navigable URL. Assert the final URL is well-formed and
  // actually under the configured site URL, not merely "not /sign-in".
  expect(page.url().startsWith(SITE_URL)).toBe(true);
  expect(new URL(page.url()).host).not.toBe("null");
});

test("a signed-out visitor with a real email-change link reaches /auth/confirm and the change applies", async ({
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

  // email_change_new (not email_change_current): production's own flow
  // -- and the bug report this regression-tests -- sends a single
  // confirmation link to the NEW address ("Secure email change" is OFF),
  // not the old one.
  //
  // admin.generateLink tags the resulting token with this exact subtype
  // (email_change_new), not the generic "email_change" the production
  // email template hardcodes in its link -- that generic type only
  // matches a token minted by a live updateUser() call, which is what
  // production actually does. verifyOtp here must use the same subtype
  // generateLink produced, or it reports "otp_expired" regardless of
  // whether the token is actually fresh.
  const { data, error } = await admin().auth.admin.generateLink({
    type: "email_change_new",
    email: originalEmail,
    newEmail,
  });
  if (error || !data.properties?.hashed_token) {
    throw error ?? new Error("generateLink did not return a hashed_token");
  }
  const userId = data.user.id;
  console.log("DEBUG generateLink", JSON.stringify({
    verification_type: data.properties.verification_type,
    action_link: data.properties.action_link,
    hashed_token_len: data.properties.hashed_token.length,
    user_email: data.user.email,
    user_new_email: data.user.new_email,
  }));

  try {
    await page.goto(`/auth/confirm?token_hash=${data.properties.hashed_token}&type=email_change_new&next=/profile`);

    await expect(page).not.toHaveURL(/\/sign-in$/);
    expect(page.url().startsWith(SITE_URL)).toBe(true);
    expect(new URL(page.url()).host).not.toBe("null");
    await expect(page).toHaveURL(`${SITE_URL}/profile`);

    // Proves verifyOtp didn't just redirect correctly but actually
    // applied the change server-side (the second, independent failure
    // reported alongside the origin bug: the new email was never
    // registered).
    const { data: authUser, error: getErr } = await admin().auth.admin.getUserById(userId);
    expect(getErr).toBeNull();
    expect(authUser?.user?.email).toBe(newEmail);
    expect(authUser?.user?.new_email ?? null).toBeNull();

    const { data: profileRow, error: profileErr } = await admin()
      .from("profiles")
      .select("email, email_status")
      .eq("id", userId)
      .single();
    expect(profileErr).toBeNull();
    expect(profileRow?.email).toBe(newEmail);
    expect(profileRow?.email_status).toBe("real");
  } finally {
    await admin().auth.admin.updateUserById(userId, { email: originalEmail, email_confirm: true });
    await admin().from("profiles").update({ email: originalEmail, email_status: "placeholder" }).eq("id", userId);
  }
});
