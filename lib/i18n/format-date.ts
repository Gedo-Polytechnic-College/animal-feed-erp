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

function getAddisDateParts(reference: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(
    reference,
  );
  const find = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return { year: find("year"), month: find("month"), day: find("day") };
}

/**
 * Retest 2026-12-24 finding 1: "today" must be Addis Ababa's calendar day,
 * not UTC's or the browser's ambient local timezone -- both drift from the
 * real business day for part of every day. Used wherever client code needs
 * an ISO (YYYY-MM-DD) "today" for display or for feeding a server RPC whose
 * own `current_date` is now pinned the same way (migration 0159).
 */
export function getAddisTodayIsoDate(reference: Date = new Date()): string {
  const { year, month, day } = getAddisDateParts(reference);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Same as getAddisTodayIsoDate, but as a Date object whose *local* getters
 * (getFullYear/getMonth/getDate) reproduce Addis Ababa's Y/M/D -- for code
 * that reads those getters (the Ethiopian date picker's day-grid math,
 * checkTransactionDate's daysBetween) regardless of the browser's own
 * ambient timezone.
 */
export function getAddisTodayLocalDate(reference: Date = new Date()): Date {
  const { year, month, day } = getAddisDateParts(reference);
  return new Date(year, month - 1, day);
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
