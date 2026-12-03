/**
 * Gregorian <-> Ethiopian calendar conversion.
 *
 * The Ethiopian calendar has 13 months: 12 of 30 days plus Pagume (5 days,
 * 6 in an Ethiopian leap year, i.e. when `year % 4 === 3`). Both calendars
 * are converted through a shared Rata Die (fixed day count) using the
 * standard algorithms from Dershowitz & Reingold, "Calendrical
 * Calculations". The Ethiopian epoch (R.D. 2796) is anchored to the known
 * pair 1 Meskerem 2000 E.C. = 12 September 2007 Gregorian.
 */

export const ETHIOPIAN_MONTH_NAMES_EN = [
  "Meskerem",
  "Tikimt",
  "Hidar",
  "Tahsas",
  "Tir",
  "Yekatit",
  "Megabit",
  "Miyazya",
  "Ginbot",
  "Sene",
  "Hamle",
  "Nehase",
  "Pagume",
] as const;

export const ETHIOPIAN_MONTH_NAMES_OM = [
  "Fulbaana",
  "Onkololeessa",
  "Sadaasa",
  "Muddee",
  "Amajjii",
  "Guraandhala",
  "Bitooteessa",
  "Elba",
  "Caamsaa",
  "Waxabajjii",
  "Adooleessa",
  "Hagayya",
  "Qaammee",
] as const;

export interface EthiopianDate {
  year: number;
  /** 1-13; month 13 is Pagume */
  month: number;
  /** 1-30 for months 1-12; 1-5 (or 1-6 in a leap year) for Pagume */
  day: number;
}

/** R.D. of 1 Meskerem, Ethiopian year 1 (29 Aug 8 CE Julian). */
const ETHIOPIC_EPOCH = 2796;
/** R.D. of 1 January, Gregorian year 1. */
const GREGORIAN_EPOCH = 1;

/** True for an Ethiopian leap year (Pagume has 6 days). */
export function isEthiopianLeapYear(ethiopianYear: number): boolean {
  return ((ethiopianYear % 4) + 4) % 4 === 3;
}

function isGregorianLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function fixedFromGregorian(year: number, month: number, day: number): number {
  const y = year - 1;
  let rd =
    GREGORIAN_EPOCH -
    1 +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) +
    Math.floor((367 * month - 362) / 12);
  rd += month > 2 ? (isGregorianLeapYear(year) ? -1 : -2) : 0;
  return rd + day;
}

function gregorianYearFromFixed(rd: number): number {
  const d0 = rd - GREGORIAN_EPOCH;
  const n400 = Math.floor(d0 / 146097);
  const d1 = ((d0 % 146097) + 146097) % 146097;
  const n100 = Math.floor(d1 / 36524);
  const d2 = d1 % 36524;
  const n4 = Math.floor(d2 / 1461);
  const d3 = d2 % 1461;
  const n1 = Math.floor(d3 / 365);
  const year = 400 * n400 + 100 * n100 + 4 * n4 + n1;
  return n100 === 4 || n1 === 4 ? year : year + 1;
}

function gregorianFromFixed(rd: number): { year: number; month: number; day: number } {
  const year = gregorianYearFromFixed(rd);
  const priorDays = rd - fixedFromGregorian(year, 1, 1);
  const correction =
    rd < fixedFromGregorian(year, 3, 1) ? 0 : isGregorianLeapYear(year) ? 1 : 2;
  const month = Math.floor((12 * (priorDays + correction) + 373) / 367);
  const day = rd - fixedFromGregorian(year, month, 1) + 1;
  return { year, month, day };
}

function fixedFromEthiopic(year: number, month: number, day: number): number {
  return (
    ETHIOPIC_EPOCH +
    365 * (year - 1) +
    Math.floor(year / 4) +
    30 * (month - 1) +
    (day - 1)
  );
}

function ethiopicFromFixed(rd: number): EthiopianDate {
  const year = Math.floor((4 * (rd - ETHIOPIC_EPOCH) + 1463) / 1461);
  const month = Math.floor((rd - fixedFromEthiopic(year, 1, 1)) / 30) + 1;
  const day = rd - fixedFromEthiopic(year, month, 1) + 1;
  return { year, month, day };
}

/** Days in a given Ethiopian month (13 = Pagume: 5, or 6 in a leap year). */
export function daysInEthiopianMonth(year: number, month: number): number {
  if (month === 13) return isEthiopianLeapYear(year) ? 6 : 5;
  return 30;
}

/** Converts a Gregorian calendar date (read in UTC) to its Ethiopian equivalent. */
export function toEthiopian(date: Date): EthiopianDate {
  const rd = fixedFromGregorian(
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate(),
  );
  return ethiopicFromFixed(rd);
}

/** Converts an Ethiopian calendar date to its Gregorian equivalent (UTC midnight). */
export function toGregorian(ethiopian: EthiopianDate): Date {
  const maxDay = daysInEthiopianMonth(ethiopian.year, ethiopian.month);
  if (
    ethiopian.month < 1 ||
    ethiopian.month > 13 ||
    ethiopian.day < 1 ||
    ethiopian.day > maxDay
  ) {
    throw new RangeError(
      `Invalid Ethiopian date: year ${ethiopian.year}, month ${ethiopian.month}, day ${ethiopian.day}`,
    );
  }
  const rd = fixedFromEthiopic(ethiopian.year, ethiopian.month, ethiopian.day);
  const { year, month, day } = gregorianFromFixed(rd);
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatEthiopianDate(
  ethiopian: EthiopianDate,
  locale: "en" | "om" = "en",
): string {
  const names = locale === "om" ? ETHIOPIAN_MONTH_NAMES_OM : ETHIOPIAN_MONTH_NAMES_EN;
  return `${names[ethiopian.month - 1]} ${ethiopian.day}, ${ethiopian.year}`;
}
