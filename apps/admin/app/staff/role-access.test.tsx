// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { A2_MIGRATION, readRoleMatrix } from "../../e2e/fake-stack/role-matrix.mjs";
import { AREA_LABELS, PLATFORM_ROLES, ROLE_LABELS, STAFF_AREAS } from "../../lib/auth/roles";
import { RoleAccess } from "./role-access";
import { accessOf } from "./role-access-data";

afterEach(cleanup);
const matrix = readRoleMatrix();

describe("the copy of the owner's table", () => {
  it("is the migration's, cell for cell", () => {
    const copy = Object.fromEntries(
      PLATFORM_ROLES.map((role) => [
        role,
        Object.fromEntries(STAFF_AREAS.map((area) => [area, accessOf(role, area)])),
      ]),
    );
    expect(copy).toEqual(matrix.access);
  });

  it("no later migration changes the table (if one does, this copy has to follow it)", () => {
    const dir = path.dirname(A2_MIGRATION);
    const changes =
      /(insert\s+into|update|delete\s+from|merge\s+into|truncate(\s+table)?)\s+app_auth\.role_area_access/i;
    const changing = readdirSync(dir).filter((f) =>
      changes.test(readFileSync(path.join(dir, f), "utf8")),
    );
    expect(changing).toEqual([path.basename(A2_MIGRATION)]);
  });
});

describe("RoleAccess", () => {
  it("shows every role and area, each cell in words", () => {
    render(<RoleAccess />);
    const table = screen.getByRole("table", { name: "What each role can see" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["Area", ...PLATFORM_ROLES.map((r) => ROLE_LABELS[r])]);
    const words = { rw: "Change", r: "View", none: "–No access" };
    for (const area of STAFF_AREAS) {
      const row = within(table).getByRole("rowheader", { name: AREA_LABELS[area] }).closest("tr")!;
      expect(
        within(row)
          .getAllByRole("cell")
          .map((c) => c.textContent),
      ).toEqual(PLATFORM_ROLES.map((r) => words[accessOf(r, area)]));
    }
  });

  it("offers no way to change it", () => {
    render(<RoleAccess />);
    for (const role of ["button", "link", "checkbox", "combobox", "textbox"])
      expect(screen.queryByRole(role)).toBeNull();
  });
});
