"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import type { EmailOtpType, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAppSettings } from "@/lib/settings";
import { LOCALE_COOKIE } from "@/lib/i18n/request";
import {
  confirmCodeSchema,
  forgotPasswordSchema,
  normalizeIdentifier,
  resetPasswordSchema,
  signInSchema,
} from "./validators";
import { resolveSignInRedirect } from "./sign-in-redirect";
import { resolveConfirmRedirect } from "./safe-redirect";
import { isCredentialExpired } from "./credential-expiry";
import { idleActivityCookie } from "./idle-session";
import { confirmFailureReason, describeConfirmError } from "./confirm-failure-reason";

export interface ActionError {
  error: string;
}

/** SH-01: username-or-email sign-in with the approved lockout rule. */
export async function signIn(input: {
  identifier: string;
  password: string;
}): Promise<ActionError | undefined> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const identifier = normalizeIdentifier(parsed.data.identifier);
  const supabase = await createClient();
  // Security pass (pre-6B): these 4 RPCs run before a session exists, so
  // the caller is otherwise anon -- exposing them to anon directly would
  // let anyone hit the Supabase REST endpoint and force a lockout
  // (register_sign_in_attempt with no real password check), enumerate
  // emails (get_email_for_identifier), or forge a sign-in audit row
  // (log_sign_in_event), all without this server action in between. This
  // is the only call site for all 4 (confirmed by search), so they now
  // run only via the service-role client; anon's grant on them is
  // revoked in the same migration.
  const admin = createAdminClient();
  const t = await getTranslations();

  // Phase 6 item 7: lazy expiry -- an auditor whose access window has
  // passed deactivates here, before the active check below, same as any
  // other deactivated account.
  await admin.rpc("expire_auditor_access");

  const { data: lookupRows } = await admin.rpc("get_email_for_identifier", {
    p_identifier: identifier,
  });
  const lookup = lookupRows?.[0];

  const GENERIC_ERROR = "Incorrect username/email or password.";
  if (!lookup) {
    return { error: GENERIC_ERROR };
  }
  if (!lookup.active) {
    return { error: t("app.accountNotActive") };
  }
  if (lookup.locked_until && new Date(lookup.locked_until) > new Date()) {
    return {
      error: t("app.accountLockedUntil", { time: new Date(lookup.locked_until).toLocaleString() }),
    };
  }

  const { error: authError } = await supabase.auth.signInWithPassword({
    email: lookup.email,
    password: parsed.data.password,
  });

  if (authError) {
    const { data: attemptRows } = await admin.rpc("register_sign_in_attempt", {
      p_profile_id: lookup.profile_id,
      p_success: false,
    });
    const attempt = attemptRows?.[0];
    const justLocked = Boolean(
      attempt?.locked_until && new Date(attempt.locked_until) > new Date(),
    );
    await admin.rpc("log_sign_in_event", {
      p_profile_id: lookup.profile_id,
      p_action: justLocked ? "sign_in_locked" : "sign_in_failed",
    });

    if (justLocked) {
      const settings = await getAppSettings(supabase);
      return { error: t("app.accountLockedJustNow", { n: settings.lockoutMinutes }) };
    }
    return { error: GENERIC_ERROR };
  }

  await admin.rpc("register_sign_in_attempt", {
    p_profile_id: lookup.profile_id,
    p_success: true,
  });

  const { data: profile } = await supabase
    .from("profiles")
    .select("must_change_password, temporary_credential_expires_at, language")
    .eq("id", lookup.profile_id)
    .single();

  // A temporary credential (MM-25 or the main_admin recovery script) is
  // only valid until settings.temporary_credential.expiry_minutes after
  // issuance -- block sign-in here, before any redirect, rather than
  // letting an expired-but-unchanged password keep working forever.
  if (profile?.must_change_password && isCredentialExpired(profile.temporary_credential_expires_at, new Date())) {
    await admin.rpc("log_sign_in_event", {
      p_profile_id: lookup.profile_id,
      p_action: "credential_expired",
    });
    await supabase.auth.signOut();
    return { error: t("app.temporaryCredentialExpired") };
  }

  await admin.rpc("log_sign_in_event", {
    p_profile_id: lookup.profile_id,
    p_action: profile?.must_change_password ? "credential_first_sign_in" : "sign_in",
  });

  const cookieStore = await cookies();

  if (profile?.language) {
    cookieStore.set(LOCALE_COOKIE, profile.language, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
  }

  // SH-17: set this NOW, not lazily on the first authenticated page
  // load -- proxy.ts treats a missing cookie as idle-expired (fail
  // closed), which would otherwise sign every fresh sign-in straight
  // back out before the session ever got a chance to exist. See
  // lib/auth/idle-session.ts's comment on IDLE_ACTIVITY_COOKIE.
  const idleSecret = process.env.IDLE_COOKIE_SECRET;
  if (idleSecret) {
    const idle = idleActivityCookie(idleSecret);
    cookieStore.set(idle.name, idle.value, idle.options);
  }

  redirect(resolveSignInRedirect(profile?.must_change_password ?? false));
}

/** SH-02: always the same response, whether or not the email exists. */
export async function requestPasswordReset(input: {
  email: string;
}): Promise<ActionError | { ok: true }> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const supabase = await createClient();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  // The Supabase recovery email template builds the actual link from
  // {{ .RedirectTo }} (this value, a bare origin) + /auth/confirm +
  // {{ .TokenHash }} -- see docs/DEPLOYMENT.md and
  // supabase/templates/recovery.html. redirectTo must be a bare origin,
  // not a path: the template appends /auth/confirm?...&next=%2Freset-password
  // itself, so a path here would land on e.g. /reset-password/auth/confirm.
  // The default {{ .ConfirmationURL }} template would skip
  // app/auth/confirm/route.ts entirely and /reset-password would never
  // see a session.
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: siteUrl,
  });

  return { ok: true };
}

/** SH-03: set a new password, from a recovery link or after a temporary credential. */
export async function resetPassword(input: {
  password: string;
  confirmPassword: string;
}): Promise<ActionError | undefined> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    return { error: "Your reset link has expired. Request a new one." };
  }

  const settings = await getAppSettings(supabase);
  const parsed = resetPasswordSchema(settings.passwordPolicy).safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });
  if (updateError) {
    return { error: updateError.message };
  }

  await supabase
    .from("profiles")
    .update({ must_change_password: false, temporary_credential_expires_at: null })
    .eq("id", auth.user.id);
  await supabase.rpc("log_profile_audit", {
    p_action: "password_changed",
    p_record_id: auth.user.id,
  });

  redirect("/dashboard");
}

/** SH-06: change password tab, requires the current password. */
export async function changeOwnPassword(input: {
  currentPassword: string;
  password: string;
  confirmPassword: string;
}): Promise<ActionError | { ok: true }> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user?.email) {
    const t = await getTranslations();
    return { error: t("app.unauthenticated") };
  }

  const settings = await getAppSettings(supabase);
  const parsed = resetPasswordSchema(settings.passwordPolicy).safeParse({
    password: input.password,
    confirmPassword: input.confirmPassword,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email: auth.user.email,
    password: input.currentPassword,
  });
  if (verifyError) {
    return { error: "Current password is not correct." };
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });
  if (updateError) {
    return { error: updateError.message };
  }

  await supabase.rpc("log_profile_audit", {
    p_action: "password_changed",
    p_record_id: auth.user.id,
  });

  return { ok: true };
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/sign-in");
}

async function finishConfirmSuccess(user: Pick<User, "id">, type: string): Promise<void> {
  if (type === "email_change") {
    await recordEmailChangeConfirmed(user.id);
  }

  // SH-17: set this NOW, same as signIn() -- verifyOtp above just
  // established a fresh session, and proxy.ts treats a missing cookie
  // as idle-expired (fail closed), which would otherwise sign the
  // visitor straight back out on the very next request.
  const idleSecret = process.env.IDLE_COOKIE_SECRET;
  if (idleSecret) {
    const idle = idleActivityCookie(idleSecret);
    const cookieStore = await cookies();
    cookieStore.set(idle.name, idle.value, idle.options);
  }
}

/**
 * Best-effort and diagnostic-only -- never changes what the visitor is
 * shown. If this request's own cookies carry an authenticated session,
 * record whether that profile's email is already "real", i.e. whether
 * an email-change had actually applied despite verifyOtp reporting a
 * failure. Only meaningful for email_change; recovery has no analogous
 * "did it apply anyway" question.
 */
async function describeEmailStatusIfSignedIn(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<Record<string, unknown>> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { authenticated_user_present: false };
  const { data: profile } = await supabase
    .from("profiles")
    .select("email_status")
    .eq("id", data.user.id)
    .maybeSingle();
  return {
    authenticated_user_present: true,
    authenticated_user_email_status: profile?.email_status ?? null,
  };
}

/**
 * Shared tail for both confirmation paths below (link click and typed
 * code entry): everything from the verifyOtp result onward is identical
 * either way.
 *
 * Found 2026-12-21 diagnosing a real production failure: @supabase/
 * auth-js's own _sessionResponse xform documents that /verify can
 * return `{ msg, code }` -- no error, no user, no session at all --
 * for at least one real scenario ("secure email_change first-
 * confirmation"). This app's old `if (error || !data.user)` check
 * treated that identically to a real GoTrue error and showed "link
 * expired", even though GoTrue raised no objection to the token at
 * all. When error is null, this request's own cookies are asked
 * directly (getUser()) for who that already-successful verification
 * was for, rather than assuming failure from an empty body. This is
 * never done when error is a real, non-null value (e.g. otp_expired):
 * an unrelated pre-existing session would prove nothing about a token
 * GoTrue just said is bad, and must not be allowed to manufacture a
 * false success.
 */
async function completeOtpVerification(
  supabase: Awaited<ReturnType<typeof createClient>>,
  result: {
    data: { user: User | null };
    error: { name?: string; status?: number; code?: string; message?: string } | null;
  },
  context: { type: string; next: string; via: "link" | "code" },
): Promise<ActionError | undefined> {
  const { data, error } = result;

  if (error || !data.user) {
    if (!error) {
      const { data: existing } = await supabase.auth.getUser();
      if (existing.user) {
        await finishConfirmSuccess(existing.user, context.type);
        redirect(resolveConfirmRedirect(context.next));
      }
    }

    const t = await getTranslations();
    const admin = createAdminClient();
    const diagnostics =
      context.type === "email_change" ? await describeEmailStatusIfSignedIn(supabase) : {};
    // No profile_id here, by construction: a failed verifyOtp never
    // reveals which account the token was for (GoTrue's own anti-
    // enumeration design), so this can only be an unattributed event --
    // the reason code and these diagnostics, never the token or email.
    await admin.from("audit_log").insert({
      action: "auth_link_confirm_failed",
      record_type: "auth_link",
      reason: confirmFailureReason(error),
      after: { link_type: context.type, via: context.via, ...describeConfirmError(error), ...diagnostics },
    });
    return { error: t("app.confirmLinkExpiredOrUsed") };
  }

  await finishConfirmSuccess(data.user, context.type);
  redirect(resolveConfirmRedirect(context.next));
}

/**
 * The POST half of app/auth/confirm's two-step confirmation (the GET
 * page only renders a button -- see its own comment for why: Supabase's
 * documented cause of "otp_expired" on a link that was never actually
 * clicked is an email scanner's GET prefetch consuming the one-time
 * token first). This is the only place verifyOtp runs for a clicked
 * password-recovery or email-change link.
 *
 * redirect() here takes a relative path, which Next.js resolves against
 * the actual request host itself -- unlike app/auth/confirm's old
 * NextResponse.redirect(`${origin}...`), there's no origin string to
 * build and so no way for this to repeat that bug.
 */
export async function confirmEmailLink(input: {
  tokenHash: string;
  type: string;
  next: string;
}): Promise<ActionError | undefined> {
  const supabase = await createClient();
  const result = await supabase.auth.verifyOtp({
    type: input.type as EmailOtpType,
    token_hash: input.tokenHash,
  });
  return completeOtpVerification(supabase, result, { type: input.type, next: input.next, via: "link" });
}

/**
 * The "enter the code instead" fallback on /auth/confirm: both email
 * templates also carry {{ .Token }}, a code (length is this project's
 * own Email OTP Length setting, not a fixed 6 -- see
 * confirmCodeSchema's comment) good for the same window as the link,
 * verified the way Supabase's own docs describe for a typed-in OTP --
 * email + token + type, not token_hash. Exists
 * because a clickable link depends on the email client/scanner not
 * interfering with it; typing a code never goes near a URL at all.
 */
export async function confirmEmailCode(input: {
  email: string;
  code: string;
  type: string;
  next: string;
}): Promise<ActionError | undefined> {
  const parsed = confirmCodeSchema.safeParse(input);
  if (!parsed.success) {
    const t = await getTranslations();
    return { error: t("app.confirmCodeInvalidFormat") };
  }

  const supabase = await createClient();
  const result = await supabase.auth.verifyOtp({
    email: parsed.data.email,
    token: parsed.data.code,
    type: parsed.data.type,
  });
  return completeOtpVerification(supabase, result, {
    type: parsed.data.type,
    next: parsed.data.next,
    via: "code",
  });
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
