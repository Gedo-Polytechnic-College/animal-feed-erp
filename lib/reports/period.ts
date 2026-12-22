/**
 * Phase 6 item 1: the day/week/month/year period filter accepted for the
 * Reports pages. Dates follow the same convention already used
 * throughout the dashboard (e.g. app/(app)/dashboard/page.tsx's
 * `new Date().toISOString().slice(0, 10)`): the UTC calendar date, not a
 * separate Addis-Ababa-aware boundary -- kept consistent with existing
 * code rather than introducing a second convention.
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

export function getPeriodRange(period: ReportPeriod, reference: Date = new Date()): { start: string; end: string } {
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
