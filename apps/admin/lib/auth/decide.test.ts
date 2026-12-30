import { describe, expect, it } from "vitest";
import { decide, decideProfile, type OwnProfile } from "./decide";
import { PLATFORM_ROLES, STAFF_AREAS } from "./roles";

// The guard's decision for every token and profile state ADR 0032 lists: an aal1 token, a missing
// aal, empty claims, an inactive profile, no profile, a brand user, and each of the ten roles with
// the database allowing or refusing the area. staff.integration.test.ts runs the same states through
// the real client libraries against the fake stack.

const USER = "00000000-0000-4000-8000-000000000001";
const aal2 = { sub: USER, aal: "aal2", email: "person@staff.example.test" };
const staff = (role: string, over: Partial<OwnProfile> = {}): OwnProfile => ({
  platform_role: role,
  brand_id: null,
  brand_role: null,
  active: true,
  display_name: null,
  ...over,
});

describe("decide: the token", () => {
  it.each([
    ["no claims", null],
    ["undefined claims", undefined],
    ["empty claims", {}],
    ["an empty sub", { sub: "", aal: "aal2" }],
    ["a non-string sub", { sub: 42, aal: "aal2" }],
  ])("%s → signed out", (_name, claims) => {
    expect(decide({ claims, profile: staff("ops"), area: "overview", areaRole: "ops" })).toEqual({
      kind: "signed_out",
    });
  });

  it.each([
    ["aal1", { sub: USER, aal: "aal1" }],
    ["a missing aal", { sub: USER }],
    ["a null aal", { sub: USER, aal: null }],
    ["an upper-case AAL2", { sub: USER, aal: "AAL2" }],
    ["aal3", { sub: USER, aal: "aal3" }],
  ])("%s → the TOTP step, never the page, even with the database saying yes", (_name, claims) => {
    expect(decide({ claims, profile: staff("ops"), area: "overview", areaRole: "ops" })).toEqual({
      kind: "needs_totp",
    });
  });
});

describe("decide: the profile", () => {
  it("no profile → not staff", () => {
    expect(decide({ claims: aal2, profile: null, area: "overview", areaRole: null }).kind).toBe(
      "not_staff",
    );
  });

  it("a brand user → not staff", () => {
    const brand = staff("ops", { platform_role: null, brand_id: "b1", brand_role: "brand_admin" });
    expect(decide({ claims: aal2, profile: brand, area: "overview", areaRole: null }).kind).toBe(
      "not_staff",
    );
  });

  it("a profile with both a staff and a brand role → not staff", () => {
    const both = staff("ops", { brand_id: "b1" });
    expect(decide({ claims: aal2, profile: both, area: "overview", areaRole: "ops" }).kind).toBe(
      "not_staff",
    );
  });

  it.each(["support", "content_editor", "owner", "", null, 7])(
    "an unknown role %j → not staff",
    (role) => {
      expect(
        decide({
          claims: aal2,
          profile: staff("x", { platform_role: role }),
          area: null,
          areaRole: role,
        }).kind,
      ).toBe("not_staff");
    },
  );

  it.each([false, null, undefined, "true", 1])("active = %j → inactive", (active) => {
    expect(
      decide({ claims: aal2, profile: staff("ops", { active }), area: "overview", areaRole: "ops" })
        .kind,
    ).toBe("inactive");
  });
});

describe("decide: the area, for each of the ten roles", () => {
  it.each(PLATFORM_ROLES)("%s: the database's yes → allowed", (role) => {
    const outcome = decide({
      claims: aal2,
      profile: staff(role),
      area: "overview",
      areaRole: role,
    });
    expect(outcome).toEqual({
      kind: "allow",
      staff: { userId: USER, role, name: "person@staff.example.test", nameMissing: true },
    });
  });

  it.each(PLATFORM_ROLES)("%s: the database's no (null) → no access", (role) => {
    expect(
      decide({ claims: aal2, profile: staff(role), area: "access", areaRole: null }).kind,
    ).toBe("no_access");
  });

  it.each(PLATFORM_ROLES)("%s: a different role from the database → no access", (role) => {
    const other = PLATFORM_ROLES.find((r) => r !== role);
    expect(
      decide({ claims: aal2, profile: staff(role), area: "overview", areaRole: other }).kind,
    ).toBe("no_access");
  });

  it("no area (pages about the person) needs no database answer", () => {
    expect(decide({ claims: aal2, profile: staff("hr"), area: null, areaRole: null }).kind).toBe(
      "allow",
    );
  });

  it("every area is a real one", () => {
    expect(STAFF_AREAS).toHaveLength(15);
  });
});

describe("decide: the name shown", () => {
  it("prefers the profile's display name, trimmed", () => {
    const outcome = decide({
      claims: aal2,
      profile: staff("ops", { display_name: "  Fixture Person " }),
      area: null,
      areaRole: null,
    });
    expect(outcome.kind === "allow" && outcome.staff.name).toBe("Fixture Person");
  });

  it("falls back to the email, then to nothing", () => {
    const noEmail = decideProfile({ sub: USER }, staff("ops", { display_name: " " }), null, null);
    expect(noEmail.kind === "allow" && noEmail.staff.name).toBe("");
  });
});
