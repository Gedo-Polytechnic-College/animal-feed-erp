"use server";

import { z } from "zod";
import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";

const contactSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  phone: z.string().trim().max(32).optional().nullable(),
});

/**
 * SH-05: a user may edit their own email and phone; name/role/username
 * are Admin-set. Changing email only requests the change through
 * Supabase Auth (double opt-in) -- profiles.email is never written
 * directly here; it is kept in sync by the trigger in
 * 0006_auth_email_sync.sql once the user confirms the new address.
 */
export async function updateOwnContactDetails(input: {
  email: string;
  phone: string;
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
    const { error: emailError } = await supabase.auth.updateUser({
      email: parsed.data.email,
    });
    if (emailError) {
      return { error: emailError.message };
    }
  }

  return { ok: true, emailChangeRequested };
}
