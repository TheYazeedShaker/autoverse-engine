import { describe, expect, it } from "vitest";
import migration from "../../../supabase/migrations/20261216120000_staff_read_wrappers.sql?raw";
import {
  READ_RPC_AREA,
  READ_RPC_MAX_DAYS,
  type DatabaseReadFunctions,
} from "./database.read-rpcs.types";

// Every wrapper's parameters, in order, as the types name them. `satisfies` keeps this list and
// DatabaseReadFunctions' Args in step: a parameter added to or dropped from either fails typecheck.
const PARAMS = {
  admin_analytics_brand_daily: ["p_from", "p_to", "p_brand"],
  admin_analytics_period_totals: ["p_from", "p_to", "p_brand"],
  admin_analytics_hourly_opens: ["p_from", "p_to", "p_brand"],
  admin_analytics_weekday_hour_opens: ["p_from", "p_to", "p_brand", "p_model"],
  admin_ops_uptime: ["p_from", "p_to", "p_brand"],
  admin_ops_failing_streaks: ["p_min_fails", "p_brand"],
} as const satisfies {
  [K in keyof DatabaseReadFunctions]: readonly (keyof DatabaseReadFunctions[K]["Args"])[];
};

/** The parameter names of `create or replace function public.<name>(...)` in the migration. */
function sqlParams(name: string): string[] {
  const start = migration.indexOf(`create or replace function public.${name}(`);
  if (start === -1) return [];
  const open = migration.indexOf("(", start);
  const close = migration.indexOf(")", open);
  return migration
    .slice(open + 1, close)
    .split(",")
    .map((p) => p.trim().split(/\s+/)[0] ?? "")
    .filter((p) => p !== "");
}

describe("staff read RPC types (A5)", () => {
  it("name every wrapper the migration creates, with its parameters in order", () => {
    const created = [...migration.matchAll(/create or replace function public\.(\w+)\(/g)].map(
      (m) => m[1],
    );
    expect(created.sort()).toEqual(Object.keys(PARAMS).sort());
    for (const [name, params] of Object.entries(PARAMS)) {
      expect(sqlParams(name), name).toEqual([...params]);
    }
  });

  it("match each wrapper's area and day cap", () => {
    for (const [name, area] of Object.entries(READ_RPC_AREA)) {
      const start = migration.indexOf(`create or replace function public.${name}(`);
      const body = migration.slice(start, migration.indexOf("end $fn$;", start));
      expect(body, name).toContain(`app_auth.require_staff('${area}', 'r')`);
      const cap = (READ_RPC_MAX_DAYS as Record<string, number>)[name];
      if (cap !== undefined) expect(body, name).toContain(`check_read_range(p_from, p_to, ${cap})`);
      else expect(body, name).not.toContain("check_read_range");
    }
  });

  it("grant each wrapper to authenticated only", () => {
    for (const name of Object.keys(PARAMS)) {
      expect(migration).toMatch(
        new RegExp(
          `revoke execute on function public\\.${name}\\([^)]*\\)\\s+from public, anon, service_role;`,
        ),
      );
      expect(migration).toMatch(
        new RegExp(`grant\\s+execute on function public\\.${name}\\([^)]*\\)\\s+to authenticated;`),
      );
    }
  });
});
