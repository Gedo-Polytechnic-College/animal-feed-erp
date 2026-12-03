import { describe, expect, it } from "vitest";
import { canIssueCredentialTo, canDeactivateAccount } from "./validators";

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
