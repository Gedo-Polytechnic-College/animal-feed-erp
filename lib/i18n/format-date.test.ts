import { describe, expect, it } from "vitest";
import { formatDate } from "./format-date";

describe("formatDate", () => {
  it("formats a plain UTC morning timestamp", () => {
    expect(formatDate("2026-01-05T08:00:00Z", "en")).toBe("1/5/2026");
  });

  it("uses Addis Ababa time, not UTC, for a timestamp just after midnight local time", () => {
    // 2026-01-05T22:30:00Z is 2026-01-06 01:30 in Africa/Addis_Ababa
    // (UTC+3) -- formatting in UTC would wrongly show the 5th.
    expect(formatDate("2026-01-05T22:30:00Z", "en")).toBe("1/6/2026");
  });

  it("gives the same result for a Date object as for its ISO string", () => {
    const iso = "2026-01-05T22:30:00Z";
    expect(formatDate(new Date(iso), "en")).toBe(formatDate(iso, "en"));
  });

  it("formats the same for om as for en (no distinct ordering set yet)", () => {
    expect(formatDate("2026-01-05T22:30:00Z", "om")).toBe(formatDate("2026-01-05T22:30:00Z", "en"));
  });
});
