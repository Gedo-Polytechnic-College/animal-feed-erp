import { afterEach, describe, expect, it, vi } from "vitest";
import { supabaseCookieOptions } from "./cookie-options";

describe("supabaseCookieOptions", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("marks cookies Secure in production (the host is always HTTPS)", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(supabaseCookieOptions()).toEqual({ secure: true });
  });

  it("does not mark cookies Secure in development (plain HTTP on localhost/LAN)", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(supabaseCookieOptions()).toEqual({ secure: false });
  });

  it("does not mark cookies Secure in test", () => {
    vi.stubEnv("NODE_ENV", "test");
    expect(supabaseCookieOptions()).toEqual({ secure: false });
  });
});
