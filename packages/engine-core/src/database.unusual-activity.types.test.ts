import { describe, expect, it } from "vitest";
import sql from "../../../supabase/migrations/20261231250000_unusual_activity.sql?raw";
import { UNUSUAL_ACTIVITY_WRITE_RPCS, type DatabaseFunctions } from "./database.types";
import {
  PROBLEMS_CHANGE_MAX,
  type PutAwayProblemRow,
  type UnusualActivityReadFunctions,
} from "./database.unusual-activity.types";

type All = UnusualActivityReadFunctions &
  Pick<DatabaseFunctions, (typeof UNUSUAL_ACTIVITY_WRITE_RPCS)[number]>;
const PARAMS = {
  admin_ops_put_away_problems: [],
  admin_solve_problem: ["p_id", "p_trace_id"],
  admin_put_away_problems: ["p_ids", "p_trace_id"],
  admin_bring_back_problems: ["p_ids", "p_trace_id"],
} as const satisfies { [K in keyof All]: readonly (keyof All[K]["Args"])[] };
const COLUMNS: Record<keyof PutAwayProblemRow, string> = {
  id: "bigint",
  at: "timestamptz",
  kind: "text",
  brand_id: "text",
  model_id: "text",
  put_away_at: "timestamptz",
  put_away_by: "text",
};
const body = (name: string) => {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  return sql.slice(start, sql.indexOf("$fn$;", start));
};

describe("unusual activity's functions", () => {
  it("are the migration's, with their parameters and columns in order", () => {
    const created = [...sql.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/g)].map(
      ([, name, params]) => [
        name,
        (params ?? "")
          .split(",")
          .map((p) => p.trim().split(/\s+/)[0])
          .filter(Boolean),
      ],
    );
    expect(created).toEqual(Object.entries(PARAMS));
    const columns = Object.entries(COLUMNS).map((c) => c.join(" "));
    expect(sql).toContain(`returns table (${columns.join(", ")})`);
  });

  it("follow the write pattern: access, rate limit, audit context, then the arguments", () => {
    for (const name of UNUSUAL_ACTIVITY_WRITE_RPCS) {
      const at = [
        "from app_auth.require_staff('overview', 'w');",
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
    for (const name of ["admin_put_away_problems", "admin_bring_back_problems"])
      expect(body(name)).toContain(`between 1 and ${PROBLEMS_CHANGE_MAX}`);
  });
});
