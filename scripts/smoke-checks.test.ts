import { describe, expect, it } from "vitest";
import { containsLikelySecret, isHealthyResponse, redirectsToSignIn } from "./smoke-checks";

describe("redirectsToSignIn", () => {
  it("accepts a 307/302 redirect whose Location includes /sign-in", () => {
    expect(redirectsToSignIn(307, "/sign-in")).toBe(true);
    expect(redirectsToSignIn(302, "https://example.com/sign-in")).toBe(true);
  });

  it("rejects a 200 (no redirect at all -- the auth gate isn't running)", () => {
    expect(redirectsToSignIn(200, null)).toBe(false);
  });

  it("rejects a redirect to somewhere other than /sign-in", () => {
    expect(redirectsToSignIn(307, "/dashboard")).toBe(false);
  });

  it("rejects a redirect status with no Location header", () => {
    expect(redirectsToSignIn(307, null)).toBe(false);
  });
});

describe("isHealthyResponse", () => {
  it("accepts exactly {status: 'ok', version: '<non-empty>'}", () => {
    expect(isHealthyResponse(200, { status: "ok", version: "0.1.0" })).toBe(true);
  });

  it("rejects a non-200 status", () => {
    expect(isHealthyResponse(500, { status: "ok", version: "0.1.0" })).toBe(false);
  });

  it("rejects a body missing version", () => {
    expect(isHealthyResponse(200, { status: "ok" })).toBe(false);
  });

  it("rejects an extra field, even an innocuous-sounding one", () => {
    expect(isHealthyResponse(200, { status: "ok", version: "0.1.0", uptimeSeconds: 42 })).toBe(false);
  });

  it("rejects status !== 'ok'", () => {
    expect(isHealthyResponse(200, { status: "degraded", version: "0.1.0" })).toBe(false);
  });

  it("rejects a non-object body", () => {
    expect(isHealthyResponse(200, null)).toBe(false);
    expect(isHealthyResponse(200, "ok")).toBe(false);
  });
});

describe("containsLikelySecret", () => {
  it("flags a Supabase URL, a key-like field, or a Postgres connection string", () => {
    expect(containsLikelySecret('{"url":"https://abc.supabase.co"}')).toBe(true);
    expect(containsLikelySecret('{"anonKey":"eyJhbGciOi..."}')).toBe(true);
    expect(containsLikelySecret("postgres://user:pass@host:5432/db")).toBe(true);
    expect(containsLikelySecret('{"serviceRole":"x"}')).toBe(true);
  });

  it("does not flag the plain, expected health response", () => {
    expect(containsLikelySecret('{"status":"ok","version":"0.1.0"}')).toBe(false);
  });
});
