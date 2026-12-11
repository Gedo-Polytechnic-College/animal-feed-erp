import { describe, expect, it } from "vitest";
import { getEthiopianMonthRange, getFiscalYearRange, getFiscalYearStartYear, getCurrentEthiopianMonth } from "./ethiopian-period";

function utc(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

describe("getEthiopianMonthRange", () => {
  it("returns an ordinary month's Gregorian range", () => {
    // Tahsas 2017 E.C. starts 10 Dec 2024, Tir starts 9 Jan 2025.
    expect(getEthiopianMonthRange(2017, 4)).toEqual({ start: "2024-12-10", end: "2025-01-09" });
  });

  it("treats Pagume (month 13) as its own short period, not folded into a neighbour", () => {
    // Pagume 2015 E.C. (a leap year, 6 days) starts 6 Sep 2023; Meskerem 2016 starts 12 Sep 2023.
    expect(getEthiopianMonthRange(2015, 13)).toEqual({ start: "2023-09-06", end: "2023-09-12" });
  });
});

describe("getFiscalYearStartYear / getFiscalYearRange (Hamle 1 - Sene 30)", () => {
  it("a date in Hamle belongs to the fiscal year starting that same Ethiopian year", () => {
    const hamle15_2016 = utc(2024, 7, 22); // 15 Hamle 2016 E.C.
    expect(getFiscalYearStartYear(hamle15_2016, 11, 1)).toBe(2016);
  });

  it("a date in Meskerem (after the fiscal year rolled over) belongs to the PRIOR year's fiscal year", () => {
    const meskerem10_2017 = utc(2024, 9, 20); // 10 Meskerem 2017 E.C.
    expect(getFiscalYearStartYear(meskerem10_2017, 11, 1)).toBe(2016);
  });

  it("fiscal year 2016 runs Hamle 1, 2016 through Sene 30, 2017 E.C.", () => {
    expect(getFiscalYearRange(2016, 11, 1)).toEqual({ start: "2024-07-08", end: "2025-07-08" });
  });
});

describe("getCurrentEthiopianMonth", () => {
  it("returns the Ethiopian year/month for a given reference date", () => {
    expect(getCurrentEthiopianMonth(utc(2025, 1, 7))).toEqual({ year: 2017, month: 4 });
  });
});
