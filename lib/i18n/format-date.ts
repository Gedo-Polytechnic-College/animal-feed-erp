import type { AppLanguage } from "@/lib/supabase/types";

// Both languages use the same numeral layout (no distinct day/month/
// year ordering has been requested for Afaan Oromo yet); kept as a
// per-language map so one can change without touching call sites.
const LOCALE_BY_LANGUAGE: Record<AppLanguage, string> = {
  en: "en-US",
  om: "en-US",
};

// Never UTC: Ethiopia is UTC+3, so a timestamp just after midnight
// local time would otherwise format as the previous calendar day.
const TIME_ZONE = "Africa/Addis_Ababa";

function isAppLanguage(language: string): language is AppLanguage {
  return language in LOCALE_BY_LANGUAGE;
}

/**
 * Formats a timestamp as a date, identically on the server and in the
 * browser (fixed locale, fixed time zone), so React never sees a
 * hydration mismatch between the two renders. `language` takes the
 * plain string next-intl's useLocale()/getLocale() return; anything
 * other than a configured AppLanguage falls back to "en".
 */
export function formatDate(value: string | Date, language: string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  const locale = LOCALE_BY_LANGUAGE[isAppLanguage(language) ? language : "en"];
  return new Intl.DateTimeFormat(locale, { timeZone: TIME_ZONE }).format(date);
}
