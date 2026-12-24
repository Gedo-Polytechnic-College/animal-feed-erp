import { getAddisTodayIsoDate } from "@/lib/i18n/format-date";

/**
 * Phase 6 item 1: the day/week/month/year period filter accepted for the
 * Reports pages. Retest 2026-12-24 finding 1: "today" is now Addis Ababa's
 * calendar day, not UTC's -- app/(app)/dashboard/page.tsx's own "today"
 * calls were fixed the same way in the same pass, so the two stay
 * consistent. The default `reference` below is UTC midnight of Addis
 * Ababa's current day (an ISO date string parses as UTC midnight), so the
 * UTC-field arithmetic the rest of this function already does continues
 * to operate correctly -- only what "today" resolves to has changed, not
 * how day/week/month/year boundaries are derived from it.
 *
 * Returns a [start, end) range as YYYY-MM-DD strings: use with
 * `.gte(column, start).lt(column, end)`. Week starts on Monday (ISO
 * week) -- a generic calendar convention, not a company-specific rule.
 */
export type ReportPeriod = "day" | "week" | "month" | "year";

export const REPORT_PERIODS: ReportPeriod[] = ["day", "week", "month", "year"];

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function getPeriodRange(
  period: ReportPeriod,
  reference: Date = new Date(getAddisTodayIsoDate()),
): { start: string; end: string } {
  const y = reference.getUTCFullYear();
  const m = reference.getUTCMonth();
  const d = reference.getUTCDate();

  if (period === "day") {
    const start = new Date(Date.UTC(y, m, d));
    const end = new Date(Date.UTC(y, m, d + 1));
    return { start: toIsoDate(start), end: toIsoDate(end) };
  }

  if (period === "week") {
    const weekday = reference.getUTCDay(); // 0 (Sun) - 6 (Sat)
    const daysSinceMonday = (weekday + 6) % 7;
    const start = new Date(Date.UTC(y, m, d - daysSinceMonday));
    const end = new Date(Date.UTC(y, m, d - daysSinceMonday + 7));
    return { start: toIsoDate(start), end: toIsoDate(end) };
  }

  if (period === "month") {
    const start = new Date(Date.UTC(y, m, 1));
    const end = new Date(Date.UTC(y, m + 1, 1));
    return { start: toIsoDate(start), end: toIsoDate(end) };
  }

  const start = new Date(Date.UTC(y, 0, 1));
  const end = new Date(Date.UTC(y + 1, 0, 1));
  return { start: toIsoDate(start), end: toIsoDate(end) };
}

export function isReportPeriod(value: string | undefined): value is ReportPeriod {
  return !!value && (REPORT_PERIODS as string[]).includes(value);
}

/**
 * The immediately preceding period of the same length -- e.g. the
 * calendar month before `currentStart`'s month, not literally "30 days
 * earlier." `currentStart` is a [start, end) boundary from
 * `getPeriodRange` (a YYYY-MM-DD string, which `Date.parse` reads as UTC
 * midnight), so one millisecond before it always falls on the last
 * instant of the previous period -- `getPeriodRange`'s own UTC-field
 * arithmetic then derives that period's own boundaries correctly for
 * every period length, including the two of unequal size (year: leap
 * years; month: 28-31 days).
 */
export function getPreviousPeriodRange(period: ReportPeriod, currentStart: string): { start: string; end: string } {
  const previousReference = new Date(Date.parse(currentStart) - 1);
  return getPeriodRange(period, previousReference);
}
