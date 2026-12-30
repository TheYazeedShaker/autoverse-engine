import { describe, expect, it } from "vitest";
import sql from "../../../supabase/migrations/20261231290000_staff_links.sql?raw";
import type { StaffLinkRow } from "./database.staff-links.types";
import {
  LINK_CHECKS_MAX,
  LINK_LENGTHS,
  STAFF_LINK_WRITE_RPCS,
  type DatabaseFunctions,
} from "./database.types";

const ROW: Record<keyof StaffLinkRow, true> = {
  id: true,
  group: true,
  name: true,
  purpose: true,
  audience: true,
  languages: true,
  url: true,
  access: true,
  offline: true,
  hidden: true,
  roles: true,
  counted_as: true,
  updated_at: true,
  check_ok: true,
  checked_at: true,
};
const PARAMS = {
  admin_save_staff_link: [
    "p_id",
    "p_group",
    "p_name",
    "p_purpose",
    "p_audience",
    "p_languages",
    "p_url",
    "p_access",
    "p_offline",
    "p_roles",
    "p_counted_as",
    "p_after",
    "p_expected_updated_at",
    "p_trace_id",
  ],
  admin_hide_staff_link: ["p_id", "p_hidden", "p_expected_updated_at", "p_trace_id"],
  admin_staff_links_checked: ["p_results", "p_trace_id"],
} as const satisfies {
  [K in (typeof STAFF_LINK_WRITE_RPCS)[number]]: readonly (keyof DatabaseFunctions[K]["Args"])[];
};
const body = (name: string) => {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  return sql.slice(start, sql.indexOf("end $fn$;", start));
};

describe("the links we hand out", () => {
  it("name every field of a link, and nothing more", () => {
    const given = body("admin_staff_links").split("order by")[0] ?? "";
    const fields = [...given.matchAll(/'(\w+)', (?:l\.|c\.|case\b)/g)].map((m) => m[1]);
    expect(fields.sort()).toEqual(Object.keys(ROW).sort());
  });

  it("name each write with its parameters in order", () => {
    expect([...STAFF_LINK_WRITE_RPCS].sort()).toEqual(Object.keys(PARAMS).sort());
    for (const [name, params] of Object.entries(PARAMS)) {
      const list = body(name).split("(")[1]?.split(")")[0] ?? "";
      const names = list.split(",").map((p) => p.trim().split(" ")[0]);
      expect(names, name).toEqual([...params]);
    }
  });

  it("have the database's limits", () => {
    const save = body("admin_save_staff_link");
    for (const field of ["name", "purpose", "audience"] as const)
      expect(save).toContain(`btrim(p_${field})) not between 1 and ${LINK_LENGTHS[field]} `);
    expect(save).toContain(`length(p_url) > ${LINK_LENGTHS.url}`);
    expect(body("admin_staff_links_checked")).toContain(`between 1 and ${LINK_CHECKS_MAX} `);
  });
});
