import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveConfirmRedirect } from "@/lib/auth/safe-redirect";
import { idleActivityCookie } from "@/lib/auth/idle-session";
import { resolveBaseUrl } from "@/lib/auth/site-url";

/**
 * Shared landing page for every Supabase Auth email link: password
 * recovery (SH-02) and both email-change paths (self-service and
 * main_admin-initiated -- lib/profile/actions.ts, lib/admin/actions.ts).
 * Supabase's own recovery/email-change email templates must be set to
 * link here with token_hash/type/next (docs/DEPLOYMENT.md), not the
 * default confirmation-URL form -- this route is what actually calls
 * verifyOtp to apply the change; nothing else in the app does.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = resolveConfirmRedirect(searchParams.get("next"));
  const base = resolveBaseUrl(request);

  if (!tokenHash || !type) {
    return NextResponse.redirect(`${base}/sign-in`);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error || !data.user) {
    if (error) console.error("DEBUG auth/confirm verifyOtp error", type, error.status, error.code, error.message);
    return NextResponse.redirect(`${base}/sign-in`);
  }

  if (type === "email_change") {
    await recordEmailChangeConfirmed(data.user.id);
  }

  const response = NextResponse.redirect(`${base}${next}`);

  // SH-17: set this NOW, same as signIn() -- verifyOtp above just
  // established a fresh session, and proxy.ts treats a missing cookie
  // as idle-expired (fail closed), which would otherwise sign the
  // visitor straight back out on the very next request.
  const idleSecret = process.env.IDLE_COOKIE_SECRET;
  if (idleSecret) {
    const idle = idleActivityCookie(idleSecret);
    response.cookies.set(idle.name, idle.value, idle.options);
  }

  return response;
}

/**
 * profiles.email/email_status are already synced by the sync_profile_email
 * trigger (0006/0147) the moment verifyOtp above applies the change --
 * this only writes the audit entry, via the service-role client because
 * verifyOtp's own session result is not guaranteed here (unconfirmed by
 * Supabase's docs for the email_change type), so auth.uid() may not be
 * reliable in this request.
 */
async function recordEmailChangeConfirmed(profileId: string): Promise<void> {
  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("email, pending_email_change_requested_by, pending_email_change_reason")
    .eq("id", profileId)
    .single();
  if (!profile) return;

  const actedAs = profile.pending_email_change_requested_by
    ? "main_admin (requested) + profile owner (confirmed via email link)"
    : "self-service (confirmed via email link)";

  await admin.from("audit_log").insert({
    user_id: profile.pending_email_change_requested_by ?? profileId,
    acted_as: actedAs,
    action: "email_changed",
    record_type: "profile",
    record_id: profileId,
    after: { email: profile.email, email_status: "real" },
    reason: profile.pending_email_change_reason,
  });

  await admin
    .from("profiles")
    .update({ pending_email_change_requested_by: null, pending_email_change_reason: null })
    .eq("id", profileId);
}
