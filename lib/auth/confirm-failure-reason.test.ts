import { describe, expect, it } from "vitest";
import { confirmFailureReason, describeConfirmError } from "./confirm-failure-reason";

describe("confirmFailureReason", () => {
  it("passes through a known GoTrue error code", () => {
    expect(confirmFailureReason({ code: "otp_expired" })).toBe("otp_expired");
  });

  it("passes through whatever code the server returns, known or not", () => {
    expect(confirmFailureReason({ code: "some_future_code" })).toBe("some_future_code");
  });

  it("names the no-error, no-user case distinctly, not as unknown_error", () => {
    expect(confirmFailureReason(null)).toBe("no_user_no_error");
  });

  it("falls back to unknown_error when a real error object has no code", () => {
    expect(confirmFailureReason({})).toBe("unknown_error");
  });
});

describe("describeConfirmError", () => {
  it("returns an empty object when there is no error", () => {
    expect(describeConfirmError(null)).toEqual({});
  });

  it("captures name, status, code and message", () => {
    expect(
      describeConfirmError({ name: "AuthApiError", status: 403, code: "otp_expired", message: "Token has expired or is invalid" }),
    ).toEqual({
      error_name: "AuthApiError",
      error_status: 403,
      error_code: "otp_expired",
      error_message: "Token has expired or is invalid",
    });
  });

  it("redacts anything shaped like an email address in the message", () => {
    const result = describeConfirmError({ message: "user someone@example.com not found" });
    expect(result.error_message).toBe("user [redacted] not found");
    expect(result.error_message).not.toMatch(/@/);
  });

  it("truncates an overly long message", () => {
    const result = describeConfirmError({ message: "x".repeat(1000) });
    expect((result.error_message as string).length).toBe(300);
  });
});
