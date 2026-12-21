"use server";

import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";

const contactSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  phone: z.string().trim().max(32).optional().nullable(),
  currentPassword: z.string().optional(),
});

/**
 * SH-05: a user may edit their own email and phone; name/role/username
 * are Admin-set. Changing email requires re-entering the current
 * password (an email change is sensitive -- it's also the recovery
 * address) and only requests the change through Supabase Auth (single
 * opt-in to the new address; "Secure email change" must be disabled in
 * the Supabase dashboard -- docs/DEPLOYMENT.md -- since the old address
 * may be a non-deliverable placeholder). profiles.email/email_status are
 * never written directly here; the trigger in 0006/0147 applies both,
 * and app/auth/confirm/route.ts audit-logs the confirmation, once the
 * user clicks the link.
 */
export async function updateOwnContactDetails(input: {
  email: string;
  phone: string;
  currentPassword?: string;
}): Promise<{ error: string } | { ok: true; emailChangeRequested: boolean }> {
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) {
    const t = await getTranslations();
    return { error: t("app.unauthenticated") };
  }

  const { error: phoneError } = await supabase
    .from("profiles")
    .update({ phone: parsed.data.phone || null })
    .eq("id", auth.user.id);
  if (phoneError) {
    return { error: phoneError.message };
  }

  const emailChangeRequested = parsed.data.email !== auth.user.email;
  if (emailChangeRequested) {
    const t = await getTranslations();
    if (!auth.user.email) {
      return { error: t("app.unauthenticated") };
    }
    if (!parsed.data.currentPassword) {
      return { error: t("app.currentPasswordRequiredForEmailChange") };
    }
    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: auth.user.email,
      password: parsed.data.currentPassword,
    });
    if (verifyError) {
      return { error: t("app.currentPasswordIncorrect") };
    }

    // The Supabase email_change template must build its link from
    // {{ .RedirectTo }} (this value, a bare origin -- the template
    // appends /auth/confirm?... itself) + {{ .TokenHash }}, same
    // reasoning as requestPasswordReset's recovery template. Without
    // this, {{ .RedirectTo }} is empty and GoTrue falls back to the
    // static site_url, which only matches this app's actual origin by
    // coincidence (breaks e.g. in CI, where the app runs on a different
    // port than the configured site_url).
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
    const { error: emailError } = await supabase.auth.updateUser(
      { email: parsed.data.email },
      { emailRedirectTo: siteUrl },
    );
    if (emailError) {
      return { error: emailError.message };
    }

    await supabase.rpc("log_profile_audit", {
      p_action: "email_change_requested",
      p_record_id: auth.user.id,
      p_after: { new_email: parsed.data.email },
    });
  }

  return { ok: true, emailChangeRequested };
}
