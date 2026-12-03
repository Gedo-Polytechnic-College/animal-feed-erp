import { describe, expect, it } from "vitest";
import { isValidEthiopianPhone, optionalPhoneSchema, requiredPhoneSchema } from "./phone";

describe("isValidEthiopianPhone", () => {
  it("accepts +251 followed by 9 digits", () => {
    expect(isValidEthiopianPhone("+251912345678")).toBe(true);
  });

  it("rejects a missing country code", () => {
    expect(isValidEthiopianPhone("0912345678")).toBe(false);
  });

  it("rejects the wrong digit count", () => {
    expect(isValidEthiopianPhone("+25191234567")).toBe(false);
    expect(isValidEthiopianPhone("+2519123456789")).toBe(false);
  });

  it("rejects non-digit characters", () => {
    expect(isValidEthiopianPhone("+251912-345-678")).toBe(false);
  });

  it("tolerates surrounding whitespace", () => {
    expect(isValidEthiopianPhone("  +251912345678  ")).toBe(true);
  });
});

describe("requiredPhoneSchema", () => {
  it("rejects an empty value", () => {
    expect(requiredPhoneSchema.safeParse("").success).toBe(false);
  });

  it("rejects a badly formatted value", () => {
    expect(requiredPhoneSchema.safeParse("0912345678").success).toBe(false);
  });

  it("accepts a valid value", () => {
    expect(requiredPhoneSchema.safeParse("+251912345678").success).toBe(true);
  });
});

describe("optionalPhoneSchema", () => {
  it("accepts an absent value", () => {
    expect(optionalPhoneSchema.safeParse(undefined).success).toBe(true);
    expect(optionalPhoneSchema.safeParse(null).success).toBe(true);
    expect(optionalPhoneSchema.safeParse("").success).toBe(true);
  });

  it("still rejects a badly formatted value when one is given", () => {
    expect(optionalPhoneSchema.safeParse("0912345678").success).toBe(false);
  });
});
