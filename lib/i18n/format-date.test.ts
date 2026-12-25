import { describe, expect, it } from "vitest";
import { formatDate, getAddisTodayIsoDate, getAddisTodayLocalDate } from "./format-date";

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

// Retest 2026-12-24 item 1 (docs/audits/2026-12-24-full-retest.md section 2,
// docs/proposals/retest-fixes.md item 1): "today" must resolve to Addis
// Ababa's (UTC+3) calendar day, not the server/browser's own. These pin
// down the two boundary instants the fix was asked to prove, rather than
// waiting for the real clock to reach them.
describe("getAddisTodayIsoDate", () => {
  it("at 00:30 Addis time (21:30 UTC the previous day), returns the new Addis day, not the still-previous UTC day", () => {
    // 2026-01-05T21:30:00Z is 2026-01-06 00:30 in Africa/Addis_Ababa --
    // a naive `new Date().toISOString().slice(0, 10)` would wrongly say
    // "2026-01-05".
    expect(getAddisTodayIsoDate(new Date("2026-01-05T21:30:00Z"))).toBe("2026-01-06");
  });

  it("at 23:30 Addis time (20:30 UTC the same day), still returns that same day, not the next one", () => {
    // 2026-01-05T20:30:00Z is 2026-01-05 23:30 in Africa/Addis_Ababa --
    // confirms the fix doesn't overshoot into tomorrow near end-of-day.
    expect(getAddisTodayIsoDate(new Date("2026-01-05T20:30:00Z"))).toBe("2026-01-05");
  });

  it("defaults to the real current instant when no reference is given", () => {
    expect(getAddisTodayIsoDate()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("getAddisTodayLocalDate", () => {
  it("at 00:30 Addis time (21:30 UTC the previous day), its local Y/M/D is the new Addis day", () => {
    const result = getAddisTodayLocalDate(new Date("2026-01-05T21:30:00Z"));
    expect([result.getFullYear(), result.getMonth(), result.getDate()]).toEqual([2026, 0, 6]);
  });

  it("at 23:30 Addis time (20:30 UTC the same day), its local Y/M/D is still that same day", () => {
    const result = getAddisTodayLocalDate(new Date("2026-01-05T20:30:00Z"));
    expect([result.getFullYear(), result.getMonth(), result.getDate()]).toEqual([2026, 0, 5]);
  });
});
