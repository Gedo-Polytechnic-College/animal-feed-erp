"use server";

import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAppSettings } from "@/lib/settings";
import { LOCALE_COOKIE } from "@/lib/i18n/request";
import {
  forgotPasswordSchema,
  normalizeIdentifier,
  resetPasswordSchema,
  signInSchema,
} from "./validators";
import { resolveSignInRedirect } from "./sign-in-redirect";
import { isCredentialExpired } from "./credential-expiry";
import { idleActivityCookie } from "./idle-session";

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
  // The Supabase recovery email template must be customized to build the
  // actual link from {{ .TokenHash }} + this value (as {{ .RedirectTo }})
  // through app/auth/confirm/route.ts -- see docs/DEPLOYMENT.md. The
  // default {{ .ConfirmationURL }} template would skip that route
  // entirely and /reset-password would never see a session.
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${siteUrl}/reset-password`,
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
