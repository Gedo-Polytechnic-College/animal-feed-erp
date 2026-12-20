import { describe, expect, it } from "vitest";
import {
  canIssueCredentialTo,
  canDeactivateAccount,
  canRequestStaffEmailChangeFor,
  isValidAuditorEndDate,
  isValidEmailAddress,
  isValidVatConfig,
  isMainAdminRole,
  isNonDevConfirmed,
  NON_DEV_CONFIRMATION_PHRASE,
} from "./validators";

describe("canIssueCredentialTo", () => {
  it("C42: refuses when the target is the caller's own account", () => {
    expect(canIssueCredentialTo("user-5", "user-5")).toBe(false);
  });

  it("allows issuing to any other account", () => {
    expect(canIssueCredentialTo("user-5", "user-1")).toBe(true);
  });
});

describe("canDeactivateAccount", () => {
  it("refuses when the target is the caller's own account", () => {
    expect(canDeactivateAccount("user-5", "user-5")).toBe(false);
  });

  it("allows deactivating any other account", () => {
    expect(canDeactivateAccount("user-5", "user-4")).toBe(true);
  });
});

describe("canRequestStaffEmailChangeFor", () => {
  it("refuses when the target is the caller's own account", () => {
    expect(canRequestStaffEmailChangeFor("user-5", "user-5")).toBe(false);
  });

  it("allows requesting a change for any other account", () => {
    expect(canRequestStaffEmailChangeFor("user-5", "user-1")).toBe(true);
  });
});

describe("isValidEmailAddress", () => {
  it("accepts a normal address", () => {
    expect(isValidEmailAddress("staff@example.com")).toBe(true);
  });

  it("rejects a missing @", () => {
    expect(isValidEmailAddress("staff.example.com")).toBe(false);
  });

  it("rejects a missing domain", () => {
    expect(isValidEmailAddress("staff@")).toBe(false);
  });

  it("rejects blank input", () => {
    expect(isValidEmailAddress("  ")).toBe(false);
  });
});

describe("isValidAuditorEndDate", () => {
  const now = new Date("2026-12-08T00:00:00Z");

  it("accepts a date in the future", () => {
    expect(isValidAuditorEndDate("2027-01-07", now)).toBe(true);
  });

  it("rejects a date in the past", () => {
    expect(isValidAuditorEndDate("2026-12-01", now)).toBe(false);
  });

  it("rejects the current moment (must be strictly after now)", () => {
    expect(isValidAuditorEndDate(now.toISOString(), now)).toBe(false);
  });

  it("rejects a blank value", () => {
    expect(isValidAuditorEndDate("", now)).toBe(false);
  });

  it("rejects a malformed date", () => {
    expect(isValidAuditorEndDate("not-a-date", now)).toBe(false);
  });
});

describe("isValidVatConfig", () => {
  it("allows VAT disabled regardless of the rate", () => {
    expect(isValidVatConfig(false, null)).toBe(true);
    expect(isValidVatConfig(false, 0)).toBe(true);
    expect(isValidVatConfig(false, 15)).toBe(true);
  });

  it("rejects VAT enabled with no rate set", () => {
    expect(isValidVatConfig(true, null)).toBe(false);
  });

  it("rejects VAT enabled with a zero or negative rate", () => {
    expect(isValidVatConfig(true, 0)).toBe(false);
    expect(isValidVatConfig(true, -5)).toBe(false);
  });

  it("allows VAT enabled with a positive rate", () => {
    expect(isValidVatConfig(true, 15)).toBe(true);
  });
});

describe("isMainAdminRole", () => {
  it("accepts main_admin", () => {
    expect(isMainAdminRole("main_admin")).toBe(true);
  });

  it("refuses every other role", () => {
    expect(isMainAdminRole("seller")).toBe(false);
    expect(isMainAdminRole("production")).toBe(false);
    expect(isMainAdminRole("formula")).toBe(false);
    expect(isMainAdminRole("management")).toBe(false);
    expect(isMainAdminRole("auditor")).toBe(false);
  });
});

describe("isNonDevConfirmed", () => {
  const actualRef = "abcprodref123";

  it("confirms when the ref and phrase both match exactly", () => {
    expect(
      isNonDevConfirmed({ typedRef: actualRef, typedPhrase: NON_DEV_CONFIRMATION_PHRASE, actualRef }),
    ).toBe(true);
  });

  it("refuses a mistyped ref", () => {
    expect(
      isNonDevConfirmed({ typedRef: "wrong-ref", typedPhrase: NON_DEV_CONFIRMATION_PHRASE, actualRef }),
    ).toBe(false);
  });

  it("refuses a mistyped confirmation phrase", () => {
    expect(isNonDevConfirmed({ typedRef: actualRef, typedPhrase: "yes", actualRef })).toBe(false);
  });

  it("refuses a close-but-not-exact phrase", () => {
    expect(
      isNonDevConfirmed({
        typedRef: actualRef,
        typedPhrase: NON_DEV_CONFIRMATION_PHRASE.toLowerCase(),
        actualRef,
      }),
    ).toBe(false);
  });

  it("refuses both missing", () => {
    expect(isNonDevConfirmed({ typedRef: "", typedPhrase: "", actualRef })).toBe(false);
  });
});
