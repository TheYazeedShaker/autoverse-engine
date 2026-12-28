// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  A2_MIGRATION,
  readRoleMatrix as migrationMatrix,
} from "../../e2e/fake-stack/role-matrix.mjs";
import { AREA_LABELS, PLATFORM_ROLES, ROLE_LABELS, STAFF_AREAS } from "../../lib/auth/roles";
import { RoleAccessTable } from "./role-access";
import { readRoleMatrix, SEEDED } from "./role-access-data";

afterEach(cleanup);
const matrix = migrationMatrix();

describe("the table for a database without admin_role_matrix", () => {
  it("is the migration's, cell for cell", () => {
    expect(SEEDED).toEqual(matrix.access);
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

describe("the table from the database", () => {
  const cells = PLATFORM_ROLES.flatMap((role) =>
    STAFF_AREAS.map((area) => ({ role, area, access: role === "hr" ? "rw" : "none" })),
  );
  /** supabase.rpc(...).retry(...).abortSignal(...), answering this. */
  const read = (answer: unknown) => {
    const query = { retry: () => query, abortSignal: async () => answer };
    return readRoleMatrix({ rpc: () => query } as unknown as SupabaseClient, vi.fn());
  };

  it("is what the page shows, not the seeded one", async () => {
    const live = await read({ data: cells, error: null });
    expect(live?.hr.finance).toBe("rw");
    expect(live?.superadmin.finance).toBe("none");
  });

  it("a missing function gives the seeded one; a failure or a missing cell gives none", async () => {
    expect(await read({ data: null, error: { code: "PGRST202" } })).toBe(SEEDED);
    expect(await read({ data: null, error: { code: "42501" } })).toBeNull();
    expect(await read({ data: cells.slice(1), error: null })).toBeNull();
    expect(await read({ data: [{ ...cells[0], role: "owner" }], error: null })).toBeNull();
  });
});

describe("RoleAccess", () => {
  it("shows every role and area, each cell in words", () => {
    render(<RoleAccessTable matrix={SEEDED} />);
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
      ).toEqual(PLATFORM_ROLES.map((r) => words[SEEDED[r][area]]));
    }
  });

  it("offers no way to change it", () => {
    render(<RoleAccessTable matrix={SEEDED} />);
    for (const role of ["button", "link", "checkbox", "combobox", "textbox"])
      expect(screen.queryByRole(role)).toBeNull();
  });
});
