import { describe, expect, it } from "vitest";
import {
  daysInEthiopianMonth,
  ETHIOPIAN_MONTH_NAMES_OM,
  formatEthiopianDate,
  isEthiopianLeapYear,
  toEthiopian,
  toGregorian,
  type EthiopianDate,
} from "./index";

function utc(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

describe("toEthiopian", () => {
  it("converts the Ethiopian millennium new year", () => {
    expect(toEthiopian(utc(2007, 9, 12))).toEqual({ year: 2000, month: 1, day: 1 });
  });

  it("converts an ordinary new year (11 September)", () => {
    expect(toEthiopian(utc(2020, 9, 11))).toEqual({ year: 2013, month: 1, day: 1 });
  });

  it("falls back to 12 September the year before a Gregorian leap year", () => {
    // Ethiopian year 2015 is an Ethiopian leap year (2015 % 4 === 3), so its
    // Pagume has 6 days and new year 2016 is pushed to 12 September 2023.
    expect(toEthiopian(utc(2023, 9, 11))).toEqual({ year: 2015, month: 13, day: 6 });
    expect(toEthiopian(utc(2023, 9, 12))).toEqual({ year: 2016, month: 1, day: 1 });
  });

  it("converts a known day well within a year", () => {
    // Ethiopian Christmas (29 Tahsas) 2017 E.C. = 7 January 2025.
    expect(toEthiopian(utc(2025, 1, 7))).toEqual({ year: 2017, month: 4, day: 29 });
  });
});

describe("toGregorian", () => {
  it("converts 1 Meskerem 2000 back to the millennium date", () => {
    expect(toGregorian({ year: 2000, month: 1, day: 1 })).toEqual(utc(2007, 9, 12));
  });

  it("rejects an invalid Pagume day in a non-leap year", () => {
    expect(isEthiopianLeapYear(2016)).toBe(false);
    expect(() => toGregorian({ year: 2016, month: 13, day: 6 })).toThrow(RangeError);
  });

  it("accepts the 6th day of Pagume in a leap year", () => {
    expect(isEthiopianLeapYear(2015)).toBe(true);
    expect(() => toGregorian({ year: 2015, month: 13, day: 6 })).not.toThrow();
  });
});

describe("isEthiopianLeapYear", () => {
  it("is leap exactly when year % 4 === 3", () => {
    expect(isEthiopianLeapYear(1999)).toBe(true);
    expect(isEthiopianLeapYear(2015)).toBe(true);
    expect(isEthiopianLeapYear(2016)).toBe(false);
    expect(isEthiopianLeapYear(2000)).toBe(false);
  });
});

describe("daysInEthiopianMonth", () => {
  it("is 30 for months 1-12", () => {
    for (let m = 1; m <= 12; m++) {
      expect(daysInEthiopianMonth(2016, m)).toBe(30);
    }
  });

  it("is 5 or 6 for Pagume depending on leap year", () => {
    expect(daysInEthiopianMonth(2016, 13)).toBe(5);
    expect(daysInEthiopianMonth(2015, 13)).toBe(6);
  });
});

describe("round trip", () => {
  it("Gregorian -> Ethiopian -> Gregorian is stable across a 5-year span", () => {
    const start = utc(2020, 1, 1);
    for (let i = 0; i < 365 * 5; i += 17) {
      const date = new Date(start.getTime() + i * 86_400_000);
      const ethiopian = toEthiopian(date);
      expect(toGregorian(ethiopian)).toEqual(date);
    }
  });

  it("Ethiopian -> Gregorian -> Ethiopian is stable for every month including Pagume", () => {
    const year = 2016; // leap year, Pagume has 6 days
    for (let month = 1; month <= 13; month++) {
      const maxDay = daysInEthiopianMonth(year, month);
      for (let day = 1; day <= maxDay; day++) {
        const ethiopian: EthiopianDate = { year, month, day };
        expect(toEthiopian(toGregorian(ethiopian))).toEqual(ethiopian);
      }
    }
  });
});

describe("formatEthiopianDate", () => {
  it("formats in English", () => {
    expect(formatEthiopianDate({ year: 2019, month: 3, day: 24 }, "en")).toBe(
      "Hidar 24, 2019",
    );
  });

  it("formats in Afaan Oromoo", () => {
    expect(formatEthiopianDate({ year: 2019, month: 3, day: 24 }, "om")).toBe(
      "Sadaasa 24, 2019",
    );
  });
});

describe("ETHIOPIAN_MONTH_NAMES_OM", () => {
  // The approved Afaan Oromoo names, month 1 through 13 -- catches any
  // future accidental edit (e.g. a near-miss spelling) to this array.
  const approved = [
    "Fulbaana",
    "Onkoloolessa",
    "Sadaasa",
    "Muddee",
    "Amajjii",
    "Guraandhala",
    "Bitootessa",
    "Ebla",
    "Caamsaa",
    "Waxabajjii",
    "Adoolessa",
    "Hagayya",
    "Qaammee",
  ];

  it.each(approved.map((name, i) => [i + 1, name] as const))(
    "month %i is %s",
    (month, name) => {
      expect(ETHIOPIAN_MONTH_NAMES_OM[month - 1]).toBe(name);
    },
  );
});
