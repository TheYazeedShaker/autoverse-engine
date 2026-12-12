import { describe, expect, it } from "vitest";
import { readRoleMatrix } from "../../e2e/fake-stack/role-matrix.mjs";
import { STAFF_ROUTES } from "../routes";
import { AREA_LABELS, PLATFORM_ROLES, ROLE_LABELS, STAFF_AREAS } from "./roles";

// The admin's lists against A2's migration: the enum, the role x area seed and the role labels. A
// new role or area in the database fails here until the admin knows it.

const matrix = readRoleMatrix();

describe("roles and areas match A2", () => {
  it("the ten roles, in the enum's order", () => {
    expect(matrix.enumRoles).toEqual([...PLATFORM_ROLES]);
    expect(matrix.roles).toEqual([...PLATFORM_ROLES]);
  });

  it("the fifteen areas, in the table's order", () => {
    expect(matrix.areaOrder).toEqual([...STAFF_AREAS]);
    expect(matrix.areas).toEqual([...STAFF_AREAS]);
  });

  it("the role labels", () => {
    expect(matrix.labels).toEqual(ROLE_LABELS);
  });

  it("the area labels (the sidebar's names)", () => {
    expect(matrix.areaLabels).toEqual(AREA_LABELS);
  });

  it("every role has an answer for every area", () => {
    for (const role of PLATFORM_ROLES) {
      for (const area of STAFF_AREAS) {
        expect(["rw", "r", "none"]).toContain(matrix.access[role]?.[area]);
      }
    }
  });

  it("the home's area is one every role can read (no one is locked out of the home)", () => {
    for (const role of PLATFORM_ROLES) {
      expect(["r", "rw"]).toContain(matrix.access[role]?.[STAFF_ROUTES.home.area]);
    }
  });
});
