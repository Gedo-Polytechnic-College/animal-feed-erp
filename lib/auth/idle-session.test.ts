import { describe, expect, it } from "vitest";
import { createIdleCookieValue, verifyIdleCookieValue, isIdleExpired, idleActivityCookie, IDLE_ACTIVITY_COOKIE } from "./idle-session";

const SECRET = "test-secret-do-not-use-in-real-env";
const OTHER_SECRET = "a-different-secret";

describe("createIdleCookieValue / verifyIdleCookieValue", () => {
  it("round-trips a valid, correctly signed value", () => {
    const now = Date.now();
    const value = createIdleCookieValue(now, SECRET);
    expect(verifyIdleCookieValue(value, SECRET)).toBe(now);
  });

  it("rejects a missing value", () => {
    expect(verifyIdleCookieValue(undefined, SECRET)).toBeNull();
    expect(verifyIdleCookieValue(null, SECRET)).toBeNull();
    expect(verifyIdleCookieValue("", SECRET)).toBeNull();
  });

  it("rejects a tampered timestamp (signature no longer matches)", () => {
    const now = Date.now();
    const value = createIdleCookieValue(now, SECRET);
    const [, signature] = value.split(".");
    const tampered = `${now + 999_999}.${signature}`;
    expect(verifyIdleCookieValue(tampered, SECRET)).toBeNull();
  });

  it("rejects a tampered signature", () => {
    const now = Date.now();
    const value = createIdleCookieValue(now, SECRET);
    const [stamp] = value.split(".");
    expect(verifyIdleCookieValue(`${stamp}.deadbeef`, SECRET)).toBeNull();
  });

  it("rejects a value signed with a different secret", () => {
    const now = Date.now();
    const value = createIdleCookieValue(now, OTHER_SECRET);
    expect(verifyIdleCookieValue(value, SECRET)).toBeNull();
  });

  it("rejects a malformed value with no separator", () => {
    expect(verifyIdleCookieValue("not-a-valid-cookie-value", SECRET)).toBeNull();
  });

  it("rejects a non-numeric timestamp", () => {
    expect(verifyIdleCookieValue("abc.deadbeef", SECRET)).toBeNull();
  });
});

describe("idleActivityCookie", () => {
  it("produces a cookie whose value verifyIdleCookieValue accepts (the moment a session starts, not lazily on a later request)", () => {
    const now = Date.now();
    const cookie = idleActivityCookie(SECRET, now);
    expect(cookie.name).toBe(IDLE_ACTIVITY_COOKIE);
    expect(verifyIdleCookieValue(cookie.value, SECRET)).toBe(now);
  });

  it("marks the cookie httpOnly and path=/ (same options everywhere it's set)", () => {
    const cookie = idleActivityCookie(SECRET);
    expect(cookie.options.httpOnly).toBe(true);
    expect(cookie.options.path).toBe("/");
    expect(cookie.options.sameSite).toBe("lax");
  });
});

describe("isIdleExpired", () => {
  const TIMEOUT_MINUTES = 15;

  it("is expired when there is no valid last-activity timestamp (fail closed)", () => {
    expect(isIdleExpired(null, Date.now(), TIMEOUT_MINUTES)).toBe(true);
  });

  it("is not expired right after activity", () => {
    const now = Date.now();
    expect(isIdleExpired(now, now, TIMEOUT_MINUTES)).toBe(false);
  });

  it("is not expired just under the timeout", () => {
    const now = Date.now();
    const lastActivity = now - (TIMEOUT_MINUTES * 60_000 - 1000);
    expect(isIdleExpired(lastActivity, now, TIMEOUT_MINUTES)).toBe(false);
  });

  it("is expired just over the timeout", () => {
    const now = Date.now();
    const lastActivity = now - (TIMEOUT_MINUTES * 60_000 + 1000);
    expect(isIdleExpired(lastActivity, now, TIMEOUT_MINUTES)).toBe(true);
  });
});
