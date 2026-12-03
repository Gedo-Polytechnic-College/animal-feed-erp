"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import type { AppLanguage } from "@/lib/supabase/types";
import { LOCALE_COOKIE } from "./request";

/**
 * SH-07: the EN | AO toggle, available even before sign-in. Sets the
 * cookie immediately; for a signed-in user it also saves profiles.language
 * so the choice is remembered for their next sign-in on any device.
 */
export async function setLocale(locale: AppLanguage): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (auth.user) {
    await supabase.from("profiles").update({ language: locale }).eq("id", auth.user.id);
  }
}
