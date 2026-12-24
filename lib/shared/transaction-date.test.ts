import { describe, expect, it } from "vitest";
import { checkTransactionDate } from "./transaction-date";

const today = new Date(2026, 11, 24);

describe("checkTransactionDate", () => {
  it("rejects a future date", () => {
    const result = checkTransactionDate(new Date(2026, 11, 25), null, { today });
    expect(result).toEqual({ ok: false, error: "future" });
  });

  it("accepts today with no reason", () => {
    expect(checkTransactionDate(today, null, { today })).toEqual({ ok: true });
  });

  it("rejects a past date with no reason", () => {
    const result = checkTransactionDate(new Date(2026, 11, 19), null, { today });
    expect(result).toEqual({ ok: false, error: "reason_required", daysBack: 5 });
  });

  it("rejects a past date with a blank (whitespace-only) reason", () => {
    const result = checkTransactionDate(new Date(2026, 11, 19), "   ", { today });
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ error: "reason_required" });
  });

  it("accepts a past date within the window given a real reason", () => {
    const result = checkTransactionDate(new Date(2026, 11, 19), "Paper backlog entry", { today });
    expect(result).toEqual({ ok: true });
  });

  it("rejects a past date beyond the window even with a reason", () => {
    const result = checkTransactionDate(new Date(2026, 10, 1), "Still have a reason", {
      today,
      maxBackdateDays: 30,
    });
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ error: "too_far_back" });
  });

  it("respects a narrower maxBackdateDays override", () => {
    const result = checkTransactionDate(new Date(2026, 11, 19), "A reason", {
      today,
      maxBackdateDays: 3,
    });
    expect(result).toMatchObject({ error: "too_far_back", daysBack: 5 });
  });
});
