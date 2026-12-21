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
 */
import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

test("a signed-out visitor with a real recovery link reaches /auth/confirm, not blocked at /sign-in", async ({
  page,
  context,
}) => {
  await context.clearCookies();

  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const email = "e2e_seller@placeholder.animal-feed-erp.local";
  const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email });
  if (error || !data.properties?.hashed_token) {
    throw error ?? new Error("generateLink did not return a hashed_token");
  }

  await page.goto(`/auth/confirm?token_hash=${data.properties.hashed_token}&type=recovery`);

  // The old bug's symptom: proxy.ts redirecting the unauthenticated
  // request away before the handler ever ran verifyOtp, landing on a
  // bare /sign-in with no query string. A valid token_hash means
  // verifyOtp should succeed and land on the handler's own redirect
  // target instead (default /dashboard, or /reset-password?forced=1 if
  // must_change_password happens to be true from global-setup) --
  // either way, proof the request reached the handler.
  await expect(page).not.toHaveURL(/\/sign-in$/);
});
