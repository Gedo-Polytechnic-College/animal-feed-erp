import { getRequestConfig } from "next-intl/server";
import { cookies } from "next/headers";
import type { AppLanguage } from "@/lib/supabase/types";

export const LOCALE_COOKIE = "NEXT_LOCALE";

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const cookieLocale = cookieStore.get(LOCALE_COOKIE)?.value;
  const locale: AppLanguage = cookieLocale === "om" ? "om" : "en";

  const messages =
    locale === "om"
      ? (await import("../../messages/om.json")).default
      : (await import("../../messages/en.json")).default;

  return { locale, messages };
});
