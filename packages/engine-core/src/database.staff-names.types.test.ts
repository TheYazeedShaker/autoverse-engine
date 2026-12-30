import { describe, expect, it } from "vitest";
import sql from "../../../supabase/migrations/20261231410000_staff_names.sql?raw";
import type { OwnProfile } from "./database.staff-names.types";
import { STAFF_NAME_MAX, STAFF_NAME_WRITE_RPCS, type DatabaseFunctions } from "./database.types";

const FIELDS: Record<keyof OwnProfile, true> = {
  name: true,
  suggested_name: true,
  email: true,
  last_sign_in_at: true,
};
const PARAMS = {
  admin_set_own_name: ["p_name", "p_expected_name", "p_trace_id"],
  admin_set_staff_name: ["p_user_id", "p_name", "p_expected_name", "p_trace_id"],
} as const satisfies {
  [K in (typeof STAFF_NAME_WRITE_RPCS)[number]]: readonly (keyof DatabaseFunctions[K]["Args"])[];
};
const body = (name: string) => {
  const start = sql.indexOf(`create or replace function ${name}(`);
  return sql.slice(start, sql.indexOf("$fn$;", start));
};

describe("a staff member's name", () => {
  it("name every field of the own profile, and nothing more", () => {
    const given = body("public.admin_own_profile").split("jsonb_build_object(")[1] ?? "";
    const fields = [...given.matchAll(/^\s*'(\w+)',/gm)].map((m) => m[1]);
    expect(fields).toEqual(Object.keys(FIELDS));
  });

  it("name each write's parameters in order, and the limit", () => {
    expect([...STAFF_NAME_WRITE_RPCS].sort()).toEqual(Object.keys(PARAMS).sort());
    for (const [name, params] of Object.entries(PARAMS)) {
      const list = body(`public.${name}`).split("(")[1]?.split(")")[0] ?? "";
      expect(
        list.split(",").map((p) => p.trim().split(" ")[0]),
        name,
      ).toEqual([...params]);
    }
    expect(body("app_auth.person_name")).toContain(`between 1 and ${STAFF_NAME_MAX}`);
  });
});
