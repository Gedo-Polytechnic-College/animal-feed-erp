import { describe, expect, it } from "vitest";
import { resolveSignInRedirect } from "./sign-in-redirect";

describe("resolveSignInRedirect", () => {
  it("C42: sends a must-change-password account to the forced reset page", () => {
    expect(resolveSignInRedirect(true)).toBe("/reset-password?forced=1");
  });

  it("sends a normal account to the dashboard", () => {
    expect(resolveSignInRedirect(false)).toBe("/dashboard");
  });
});
