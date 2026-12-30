import { describe, expect, it } from "vitest";
import answers from "../../../supabase/migrations/20261231270000_ngen_sign_in_answers.sql?raw";
import signOut from "../../../supabase/migrations/20261231330000_ngen_sign_out.sql?raw";
import { NGEN_SIGN_IN_WRITE_RPCS, type DatabaseFunctions } from "./database.types";

const sql = answers + signOut;
type All = Pick<DatabaseFunctions, (typeof NGEN_SIGN_IN_WRITE_RPCS)[number]>;
const PARAMS = {
  admin_mark_ngen_sign_in_fine: ["p_at", "p_flag", "p_country", "p_trace_id"],
  admin_set_ngen_countries: ["p_org_id", "p_countries", "p_expected", "p_trace_id"],
  admin_sign_out_ngen_person: ["p_at", "p_country", "p_trace_id"],
} as const satisfies { [K in keyof All]: readonly (keyof All[K]["Args"])[] };

describe("the functions that answer N-Gen's sign-ins", () => {
  it("are the migrations', with their parameters in order", () => {
    const created = [...sql.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/g)].map(
      ([, name, params]) => [name, (params ?? "").split(",").map((p) => p.trim().split(/\s+/)[0])],
    );
    expect(created).toEqual(Object.entries(PARAMS));
  });

  it("follow the write pattern: access, rate limit, audit context, then the arguments", () => {
    for (const name of NGEN_SIGN_IN_WRITE_RPCS) {
      const start = sql.indexOf(`create or replace function public.${name}(`);
      const fn = sql.slice(start, sql.indexOf("$fn$;", start));
      const at = [
        "from app_auth.require_staff('system', 'w');",
        "perform app_auth.take_staff_write();",
        "perform app_auth.audit_context(p_trace_id);",
        "raise exception",
      ].map((step) => fn.indexOf(step));
      expect(at.includes(-1), name).toBe(false);
      expect(
        [...at].sort((a, b) => a - b),
        name,
      ).toEqual(at);
    }
  });
});
