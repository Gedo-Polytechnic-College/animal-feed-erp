import { describe, expect, it } from "vitest";
import { resolveConfirmRedirect } from "./safe-redirect";

describe("resolveConfirmRedirect", () => {
  it("allows /reset-password", () => {
    expect(resolveConfirmRedirect("/reset-password")).toBe("/reset-password");
  });

  it("allows /profile", () => {
    expect(resolveConfirmRedirect("/profile")).toBe("/profile");
  });

  it("allows /", () => {
    expect(resolveConfirmRedirect("/")).toBe("/");
  });

  it("falls back to the default when next is null", () => {
    expect(resolveConfirmRedirect(null)).toBe("/dashboard");
  });

  it("falls back to the default for an unlisted relative path", () => {
    expect(resolveConfirmRedirect("/admin-takeover")).toBe("/dashboard");
  });

  it("rejects an absolute URL to another origin", () => {
    expect(resolveConfirmRedirect("https://evil.com")).toBe("/dashboard");
  });

  it("rejects a protocol-relative URL", () => {
    expect(resolveConfirmRedirect("//evil.com")).toBe("/dashboard");
  });

  it("rejects a backslash-prefixed path some browsers treat as protocol-relative", () => {
    expect(resolveConfirmRedirect("/\\evil.com")).toBe("/dashboard");
  });

  it("rejects a javascript: URL", () => {
    expect(resolveConfirmRedirect("javascript:alert(1)")).toBe("/dashboard");
  });
});
