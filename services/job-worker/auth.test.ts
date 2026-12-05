import { describe, expect, it } from "vitest";
import {
  authorize,
  bearerToken,
  constantTimeEqual,
  isStaffAccess,
  isStaffArea,
  PLATFORM_ROLES,
  STAFF_AREAS,
  staffFrom,
} from "../shared/auth";
import { requireEnv } from "../shared/log";

const JWT = "aaa.bbb.ccc";
const deps = (overrides: Partial<Parameters<typeof authorize>[1]> = {}) => ({
  cronSecret: "s3cret-value",
  isStaff: async (jwt: string) => jwt === JWT,
  ...overrides,
});

describe("authorize", () => {
  it("lets the cron call in with the shared secret", async () => {
    expect(await authorize("Bearer s3cret-value", deps())).toBe("cron");
  });

  it("lets a superadmin/ops user in with their JWT (manual run now)", async () => {
    expect(await authorize(`Bearer ${JWT}`, deps())).toBe("staff");
  });

  it("refuses a wrong secret, a non-manager JWT, and no credentials at all", async () => {
    expect(await authorize("Bearer wrong", deps())).toBeNull();
    expect(await authorize("Bearer x.y.z", deps())).toBeNull();
    expect(await authorize(null, deps())).toBeNull();
    expect(await authorize("Basic s3cret-value", deps())).toBeNull();
  });

  it("fails closed when the secret isn't configured, even for an empty bearer", async () => {
    expect(await authorize("Bearer ", deps({ cronSecret: undefined }))).toBeNull();
    expect(await authorize("Bearer undefined", deps({ cronSecret: undefined }))).toBeNull();
  });

  it("never asks the auth server about something that isn't a JWT", async () => {
    let asked = false;
    await authorize("Bearer not-a-jwt", deps({ isStaff: async () => (asked = true) }));
    expect(asked).toBe(false);
  });
});

describe("constantTimeEqual", () => {
  it("compares by value, whatever the lengths", async () => {
    expect(await constantTimeEqual("abc", "abc")).toBe(true);
    expect(await constantTimeEqual("abc", "abd")).toBe(false);
    expect(await constantTimeEqual("abc", "abcd")).toBe(false);
  });
});

describe("bearerToken", () => {
  it("reads a Bearer token and nothing else", () => {
    expect(bearerToken("Bearer abc.def")).toBe("abc.def");
    expect(bearerToken("Bearer ")).toBeNull();
    expect(bearerToken("Basic abc")).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });
});

describe("requireEnv", () => {
  it("names every missing variable (never a value) so a bad deploy is obvious", () => {
    const env: Record<string, string> = { A: "1" };
    expect(requireEnv((n) => env[n], ["A", "B", "C"])).toEqual({ ok: false, missing: ["B", "C"] });
    expect(requireEnv((n) => env[n], ["A"])).toEqual({ ok: true, values: { A: "1" } });
  });
});

describe("staffFrom (the last step of requireStaff, ADR 0032 DB-2)", () => {
  const sub = "00000000-0000-0000-0000-0000000000f2";

  it("accepts each of the ten roles at aal2 (staff_role_for has already checked the area)", () => {
    for (const role of PLATFORM_ROLES) {
      expect(staffFrom({ sub, aal: "aal2" }, role)).toEqual({ userId: sub, role });
    }
  });

  it("refuses anything below aal2, a missing aal included", () => {
    expect(staffFrom({ sub, aal: "aal1" }, "superadmin")).toBeNull();
    expect(staffFrom({ sub }, "superadmin")).toBeNull();
    expect(staffFrom({ sub, aal: null }, "ops")).toBeNull();
    expect(staffFrom({ sub, aal: "AAL2" }, "ops")).toBeNull();
  });

  it("refuses no access (null), the dropped roles, the Nmesis ids and no claims", () => {
    for (const role of [
      "support",
      "content_editor",
      "owner",
      "viewer",
      null,
      undefined,
      "",
      "superadmin ",
      "SUPERADMIN",
    ]) {
      expect(staffFrom({ sub, aal: "aal2" }, role)).toBeNull();
    }
    expect(staffFrom(null, "ops")).toBeNull();
    expect(staffFrom(undefined, "ops")).toBeNull();
  });

  it("refuses claims with no user id", () => {
    expect(staffFrom({ aal: "aal2" }, "ops")).toBeNull();
    expect(staffFrom({ sub: "", aal: "aal2" }, "ops")).toBeNull();
    expect(staffFrom({ sub: 42, aal: "aal2" }, "ops")).toBeNull();
  });
});

describe("the role and area lists (mirrors of the database's, migration 20261203120000)", () => {
  it("holds the ten roles and fifteen areas, in the table's order", () => {
    expect(PLATFORM_ROLES).toEqual([
      "superadmin",
      "ops",
      "sales",
      "finance",
      "artist",
      "tech",
      "advisor",
      "marketing",
      "hr",
      "read_only",
    ]);
    expect(STAFF_AREAS).toEqual([
      "overview",
      "catalogue",
      "brochures",
      "distribution",
      "protection",
      "leads",
      "analytics",
      "clients",
      "plans",
      "prices",
      "finance",
      "changes",
      "system",
      "staff",
      "access",
    ]);
  });

  it("validates an area and an access exactly, so requireStaff fails closed on anything else", () => {
    for (const area of STAFF_AREAS) expect(isStaffArea(area)).toBe(true);
    for (const bad of ["", "System", "system ", "money", null, undefined, 1]) {
      expect(isStaffArea(bad)).toBe(false);
    }
    expect(isStaffAccess("r")).toBe(true);
    expect(isStaffAccess("w")).toBe(true);
    for (const bad of ["rw", "R", "read", "write", "none", "", null, undefined]) {
      expect(isStaffAccess(bad)).toBe(false);
    }
  });
});
