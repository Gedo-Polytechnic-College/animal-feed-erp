/**
 * Phase 5B-1/5B-2: the one Ethiopian-calendar month/fiscal-year
 * definition shared by the commission summaries (5B-1) and the
 * financial reports and monthly overhead (5B-2) -- the approved plan's
 * "use one month definition everywhere, and state which" (Q28). Built
 * on lib/ethiopian-calendar, the existing Gregorian<->Ethiopian
 * converter, and returns the same [start, end) ISO-date-string shape
 * as lib/reports/period.ts's getPeriodRange, so callers can treat an
 * Ethiopian period exactly like a Gregorian one.
 *
 * Pagume (month 13, the 5-6 day 13th month) is its own period here,
 * never folded into Hamle or Meskerem -- it already is its own month
 * in lib/ethiopian-calendar, and merging it into a neighbour would be
 * an extra rule nobody asked for.
 *
 * The fiscal year is Hamle 1 - Sene 30 (the user's Q28 answer, stored
 * as settings fiscal_year.start_month = 11, start_day = 1 by 0115):
 * Hamle(Y) through Pagume(Y), then Meskerem(Y+1) through Sene(Y+1).
 * start_day is always 1 in practice (the settings UI offers no other
 * value) but is taken as a parameter rather than assumed, since the
 * setting itself is generic.
 */
import { daysInEthiopianMonth, toEthiopian, toGregorian, type EthiopianDate } from "@/lib/ethiopian-calendar";

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The Ethiopian month containing `reference` (UTC calendar date), as {year, month} (month 1-13). */
export function getCurrentEthiopianMonth(reference: Date = new Date()): { year: number; month: number } {
  const e = toEthiopian(reference);
  return { year: e.year, month: e.month };
}

/** [start, end) ISO-date-string range for one Ethiopian month (month 13 = Pagume, its own short period). */
export function getEthiopianMonthRange(year: number, month: number): { start: string; end: string } {
  const start = toGregorian({ year, month, day: 1 });
  const nextMonth = month === 13 ? 1 : month + 1;
  const nextYear = month === 13 ? year + 1 : year;
  const end = toGregorian({ year: nextYear, month: nextMonth, day: 1 });
  return { start: toIsoDate(start), end: toIsoDate(end) };
}

/**
 * The Ethiopian fiscal year containing `reference`, identified by its
 * start year (e.g. fiscal year "2017" runs Hamle 1, 2017 - Sene 30,
 * 2018 E.C.). start_month/start_day come from the fiscal_year.*
 * settings (11/1 for Hamle 1 - Sene 30).
 */
export function getFiscalYearStartYear(
  reference: Date,
  startMonth: number,
  startDay: number,
): number {
  const e = toEthiopian(reference);
  const refIsBeforeStart = e.month < startMonth || (e.month === startMonth && e.day < startDay);
  return refIsBeforeStart ? e.year - 1 : e.year;
}

/** The Ethiopian calendar day immediately before {year, month, day}. */
function ethiopianDayBefore(year: number, month: number, day: number): EthiopianDate {
  if (day > 1) return { year, month, day: day - 1 };
  const prevMonth = month === 1 ? 13 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  return { year: prevYear, month: prevMonth, day: daysInEthiopianMonth(prevYear, prevMonth) };
}

/** [start, end) ISO-date-string range for the fiscal year starting at `startYear` E.C. */
export function getFiscalYearRange(
  startYear: number,
  startMonth: number,
  startDay: number,
): { start: string; end: string } {
  const start = toGregorian({ year: startYear, month: startMonth, day: startDay });

  // end = the day after the last day of the fiscal year, i.e. exactly
  // one Ethiopian year after start_month/start_day.
  const lastDay = ethiopianDayBefore(startYear + 1, startMonth, startDay);
  const endInclusive = toGregorian(lastDay);
  const end = new Date(endInclusive);
  end.setUTCDate(end.getUTCDate() + 1);

  return { start: toIsoDate(start), end: toIsoDate(end) };
}
