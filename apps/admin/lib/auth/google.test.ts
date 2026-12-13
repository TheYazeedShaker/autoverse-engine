import { describe, expect, it } from "vitest";
import { googleSignInEnabled } from "./google";

// ADMIN_GOOGLE_SIGNIN: exactly "on" shows Google; anything else, unset included, hides it.

describe("googleSignInEnabled", () => {
  it("is on only for the exact value on", () => {
    expect(googleSignInEnabled({ ADMIN_GOOGLE_SIGNIN: "on" })).toBe(true);
  });

  it.each([undefined, "", "off", "ON", "On", " on", "on ", "true", "1", "yes"])(
    "is off for %j",
    (value) => {
      expect(googleSignInEnabled({ ADMIN_GOOGLE_SIGNIN: value })).toBe(false);
    },
  );

  it("is off when the variable is missing", () => {
    expect(googleSignInEnabled({})).toBe(false);
  });
});
