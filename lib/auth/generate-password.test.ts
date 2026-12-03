import { describe, expect, it } from "vitest";
import { generateTemporaryPassword } from "./generate-password";
import { validatePassword } from "./validators";

const POLICY = { minLength: 8, requireNumber: true };

describe("generateTemporaryPassword", () => {
  it("always satisfies the password policy", () => {
    for (let i = 0; i < 200; i++) {
      const password = generateTemporaryPassword(POLICY);
      expect(validatePassword(password, POLICY)).toEqual([]);
    }
  });

  it("is at least as long as the configured minimum", () => {
    const password = generateTemporaryPassword({ minLength: 14, requireNumber: true });
    expect(password.length).toBeGreaterThanOrEqual(14);
  });

  it("produces different passwords on each call", () => {
    const passwords = new Set(Array.from({ length: 20 }, () => generateTemporaryPassword(POLICY)));
    expect(passwords.size).toBe(20);
  });
});
