import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { classifyAuthError, errorCode } from "./errors";

describe("classifyAuthError", () => {
  it.each([
    [
      new AuthApiError("Request rate limit reached", 429, "over_request_rate_limit"),
      "rate_limited",
    ],
    [
      new AuthApiError("email rate limit exceeded", 429, "over_email_send_rate_limit"),
      "rate_limited",
    ],
    [{ code: "over_sms_send_rate_limit", status: 400 }, "rate_limited"],
    [new AuthRetryableFetchError("fetch failed", 0), "unavailable"],
    [new AuthApiError("Internal error", 500, "unexpected_failure"), "unavailable"],
    [{ status: 503 }, "unavailable"],
    [new AuthApiError("Invalid login credentials", 400, "invalid_credentials"), "rejected"],
    [new AuthApiError("Signups not allowed for otp", 422, "otp_disabled"), "rejected"],
    [null, "rejected"],
    [undefined, "rejected"],
  ])("%o reads as %s", (error, expected) => {
    expect(classifyAuthError(error)).toBe(expected);
  });
});

describe("errorCode: for the logs, never the message", () => {
  it("keeps a plain code", () => {
    expect(
      errorCode(new AuthApiError("Invalid login credentials", 400, "invalid_credentials")),
    ).toBe("invalid_credentials");
  });
  it("falls back to the class name", () => {
    expect(errorCode(new AuthRetryableFetchError("fetch failed: someone@example.test", 0))).toBe(
      "AuthRetryableFetchError",
    );
  });
  it("never passes free text through", () => {
    expect(errorCode({ code: "user someone@example.test not found", name: "a b" })).toBe("unknown");
    expect(errorCode(undefined)).toBe("unknown");
  });
});
