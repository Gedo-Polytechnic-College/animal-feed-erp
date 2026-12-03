import { describe, expect, it } from "vitest";
import {
  isEmailLikeIdentifier,
  normalizeIdentifier,
  validatePassword,
  resetPasswordSchema,
} from "./validators";

const POLICY = { minLength: 8, requireNumber: true };

describe("isEmailLikeIdentifier", () => {
  it("treats anything containing @ as an email", () => {
    expect(isEmailLikeIdentifier("seller@example.com")).toBe(true);
    expect(isEmailLikeIdentifier("seller")).toBe(false);
  });
});

describe("normalizeIdentifier", () => {
  it("trims and lowercases", () => {
    expect(normalizeIdentifier("  Seller@Example.com  ")).toBe("seller@example.com");
  });
});

describe("validatePassword", () => {
  it("accepts a password meeting the approved policy (8+ chars, a number)", () => {
    expect(validatePassword("abcd1234", POLICY)).toEqual([]);
  });

  it("rejects a password shorter than the minimum", () => {
    expect(validatePassword("abc1", POLICY)).toContain("Must be at least 8 characters.");
  });

  it("rejects a password with no digit", () => {
    expect(validatePassword("abcdefgh", POLICY)).toContain(
      "Must include at least one number.",
    );
  });

  it("reports both errors when both rules fail", () => {
    expect(validatePassword("abc", POLICY)).toHaveLength(2);
  });
});

describe("resetPasswordSchema", () => {
  const schema = resetPasswordSchema(POLICY);

  it("accepts matching, policy-valid passwords", () => {
    const result = schema.safeParse({ password: "abcd1234", confirmPassword: "abcd1234" });
    expect(result.success).toBe(true);
  });

  it("rejects mismatched passwords", () => {
    const result = schema.safeParse({ password: "abcd1234", confirmPassword: "abcd1235" });
    expect(result.success).toBe(false);
  });

  it("rejects a policy-invalid password even if both fields match", () => {
    const result = schema.safeParse({ password: "short1", confirmPassword: "short1" });
    expect(result.success).toBe(false);
  });
});
