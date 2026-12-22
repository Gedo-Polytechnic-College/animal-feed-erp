import { describe, expect, it } from "vitest";
import { getPeriodRange, getPreviousPeriodRange, isReportPeriod } from "./period";

describe("getPeriodRange", () => {
  const wednesday = new Date("2026-12-09T10:00:00Z"); // Wed, mid-month, mid-year

  it("day: just that calendar day", () => {
    expect(getPeriodRange("day", wednesday)).toEqual({ start: "2026-12-09", end: "2026-12-10" });
  });

  it("week: Monday through the following Monday (ISO week)", () => {
    expect(getPeriodRange("week", wednesday)).toEqual({ start: "2026-12-07", end: "2026-12-14" });
  });

  it("week: a Monday reference is its own week start", () => {
    expect(getPeriodRange("week", new Date("2026-12-07T00:00:00Z"))).toEqual({
      start: "2026-12-07",
      end: "2026-12-14",
    });
  });

  it("week: a Sunday reference belongs to the week that started the previous Monday", () => {
    expect(getPeriodRange("week", new Date("2026-12-13T23:00:00Z"))).toEqual({
      start: "2026-12-07",
      end: "2026-12-14",
    });
  });

  it("month: the 1st through the 1st of next month", () => {
    expect(getPeriodRange("month", wednesday)).toEqual({ start: "2026-12-01", end: "2027-01-01" });
  });

  it("year: Jan 1 through Jan 1 of next year", () => {
    expect(getPeriodRange("year", wednesday)).toEqual({ start: "2026-01-01", end: "2027-01-01" });
  });

  it("month: rolls over a leap-year February correctly", () => {
    expect(getPeriodRange("month", new Date("2028-02-15T00:00:00Z"))).toEqual({
      start: "2028-02-01",
      end: "2028-03-01",
    });
  });
});

describe("getPreviousPeriodRange", () => {
  it("day: the calendar day before", () => {
    expect(getPreviousPeriodRange("day", "2026-12-09")).toEqual({ start: "2026-12-08", end: "2026-12-09" });
  });

  it("week: the ISO week before", () => {
    expect(getPreviousPeriodRange("week", "2026-12-07")).toEqual({ start: "2026-11-30", end: "2026-12-07" });
  });

  it("month: the month before, including a December-to-November rollback", () => {
    expect(getPreviousPeriodRange("month", "2026-12-01")).toEqual({ start: "2026-11-01", end: "2026-12-01" });
  });

  it("month: a January start rolls back to the previous December (year boundary)", () => {
    expect(getPreviousPeriodRange("month", "2027-01-01")).toEqual({ start: "2026-12-01", end: "2027-01-01" });
  });

  it("month: a 31-day month followed by a 1-day-shorter one still lands on the right month", () => {
    // March 1 - 1ms is the last instant of Feb 28 (2026, not a leap year).
    expect(getPreviousPeriodRange("month", "2026-03-01")).toEqual({ start: "2026-02-01", end: "2026-03-01" });
  });

  it("year: the year before, including a leap-year boundary", () => {
    expect(getPreviousPeriodRange("year", "2028-01-01")).toEqual({ start: "2027-01-01", end: "2028-01-01" });
  });
});

describe("isReportPeriod", () => {
  it("accepts the four valid periods", () => {
    expect(isReportPeriod("day")).toBe(true);
    expect(isReportPeriod("week")).toBe(true);
    expect(isReportPeriod("month")).toBe(true);
    expect(isReportPeriod("year")).toBe(true);
  });

  it("rejects anything else, including undefined", () => {
    expect(isReportPeriod("decade")).toBe(false);
    expect(isReportPeriod(undefined)).toBe(false);
    expect(isReportPeriod("")).toBe(false);
  });
});
