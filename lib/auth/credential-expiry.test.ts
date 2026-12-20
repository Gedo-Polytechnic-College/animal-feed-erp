import { describe, expect, it } from "vitest";
import { isCredentialExpired } from "./credential-expiry";

describe("isCredentialExpired", () => {
  const now = new Date("2026-01-01T12:00:00Z");

  it("is not expired when no temporary credential was ever issued", () => {
    expect(isCredentialExpired(null, now)).toBe(false);
  });

  it("is not expired before the expiry time", () => {
    expect(isCredentialExpired("2026-01-01T12:00:01Z", now)).toBe(false);
  });

  it("is expired exactly at the expiry time", () => {
    expect(isCredentialExpired("2026-01-01T12:00:00Z", now)).toBe(true);
  });

  it("is expired after the expiry time", () => {
    expect(isCredentialExpired("2026-01-01T11:59:59Z", now)).toBe(true);
  });
});
