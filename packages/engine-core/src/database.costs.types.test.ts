import { describe, expect, it } from "vitest";
import sql from "../../../supabase/migrations/20261231280000_costs.sql?raw";
import { COST_NOTE_MAX_LENGTH, FX_RATE_MAX, TYPED_COST_CATEGORIES } from "./database.costs.types";
import { COST_WRITE_RPCS, type DatabaseFunctions } from "./database.types";

type All = Pick<DatabaseFunctions, (typeof COST_WRITE_RPCS)[number]>;
const PARAMS = {
  admin_save_cost: [
    "p_id",
    "p_month",
    "p_category",
    "p_amount",
    "p_currency",
    "p_org_id",
    "p_note",
    "p_recurring",
    "p_expected_updated_at",
    "p_trace_id",
  ],
  admin_remove_cost: ["p_id", "p_expected_updated_at", "p_trace_id"],
  admin_set_fx_rate: ["p_month", "p_usd_to_egp", "p_note", "p_expected_usd_to_egp", "p_trace_id"],
} as const satisfies { [K in keyof All]: readonly (keyof All[K]["Args"])[] };
const body = (name: string) => {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  return sql.slice(start, sql.indexOf("$fn$;", start));
};

describe("the costs' functions", () => {
  it("are the migration's, with their parameters in order", () => {
    const created = [...sql.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/g)].map(
      ([, name, params]) => [name, (params ?? "").split(",").map((p) => p.trim().split(/\s+/)[0])],
    );
    expect(created).toEqual(Object.entries(PARAMS));
  });

  it("follow the write pattern: access, rate limit, audit context, then the arguments", () => {
    for (const name of COST_WRITE_RPCS) {
      const at = [
        "from app_auth.require_staff('finance', 'w');",
        "perform app_auth.take_staff_write();",
        "perform app_auth.audit_context(p_trace_id);",
        "raise exception",
      ].map((step) => body(name).indexOf(step));
      expect(at.includes(-1), name).toBe(false);
      expect(
        [...at].sort((a, b) => a - b),
        name,
      ).toEqual(at);
    }
  });

  it("take the categories and the limits the types name", () => {
    expect(body("admin_save_cost")).toContain(
      `p_category not in (${TYPED_COST_CATEGORIES.map((c) => `'${c}'`).join(", ")})`,
    );
    for (const name of ["admin_save_cost", "admin_set_fx_rate"])
      expect(body(name)).toContain(`length(v_note) > ${COST_NOTE_MAX_LENGTH}`);
    expect(body("admin_set_fx_rate")).toContain(`p_usd_to_egp > ${FX_RATE_MAX}`);
  });
});
