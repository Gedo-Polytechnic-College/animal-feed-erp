import { describe, expect, it } from "vitest";
import { confirmFailureReason } from "./confirm-failure-reason";

describe("confirmFailureReason", () => {
  it("passes through a known GoTrue error code", () => {
    expect(confirmFailureReason({ code: "otp_expired" })).toBe("otp_expired");
  });

  it("passes through whatever code the server returns, known or not", () => {
    expect(confirmFailureReason({ code: "some_future_code" })).toBe("some_future_code");
  });

  it("falls back to unknown_error when there is no error object", () => {
    expect(confirmFailureReason(null)).toBe("unknown_error");
  });

  it("falls back to unknown_error when the error has no code", () => {
    expect(confirmFailureReason({})).toBe("unknown_error");
  });
});
