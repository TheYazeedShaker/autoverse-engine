import { describe, expect, it } from "vitest";
import a10 from "../../../supabase/migrations/20261216220000_catalogue_expand.sql?raw";
import { CATALOGUE_WRITE_RPCS, type DatabaseFunctions, type SaleStatus } from "./database.types";

// The A10 catalogue writes, as DatabaseFunctions types them, against the migration that creates
// them. `satisfies` keeps this list and the Args in step: a parameter added to or dropped from
// either fails typecheck; the tests below fail when the SQL differs.
const PARAMS = {
  admin_set_model_sale_status: ["p_model_id", "p_sale_status", "p_trace_id"],
  admin_set_option_selectable: [
    "p_option_id",
    "p_selectable",
    "p_reason_en",
    "p_reason_ar",
    "p_trace_id",
  ],
  admin_save_configurator_config: ["p_model_id", "p_document", "p_trace_id"],
} as const satisfies {
  [K in (typeof CATALOGUE_WRITE_RPCS)[number]]: readonly (keyof DatabaseFunctions[K]["Args"])[];
};

/** The body of `create or replace function public.<name>(...)` up to its end. */
function body(name: string): string {
  const start = a10.indexOf(`create or replace function public.${name}(`);
  if (start === -1) return "";
  return a10.slice(start, a10.indexOf("end $fn$;", start));
}

/** The parameter names of `create or replace function public.<name>(...)`, in order. */
function sqlParams(name: string): string[] {
  const start = a10.indexOf(`create or replace function public.${name}(`);
  if (start === -1) return [];
  const open = a10.indexOf("(", start);
  const close = a10.indexOf(")", open);
  return a10
    .slice(open + 1, close)
    .split(",")
    .map((p) => p.trim().split(/\s+/)[0] ?? "")
    .filter((p) => p !== "");
}

describe("catalogue write RPC types (A10)", () => {
  it("name each write with its parameters in order", () => {
    expect([...CATALOGUE_WRITE_RPCS].sort()).toEqual(Object.keys(PARAMS).sort());
    for (const [name, params] of Object.entries(PARAMS)) {
      expect(sqlParams(name), name).toEqual([...params]);
    }
  });

  it("follow the write pattern: catalogue area, rate limit, audit context, in that order", () => {
    for (const name of CATALOGUE_WRITE_RPCS) {
      const fn = body(name);
      const staff = fn.indexOf("from app_auth.require_staff('catalogue', 'w')");
      const take = fn.indexOf("perform app_auth.take_staff_write();");
      const audit = fn.indexOf("perform app_auth.audit_context(p_trace_id);");
      expect(staff, name).toBeGreaterThan(-1);
      expect(take, name).toBeGreaterThan(staff);
      expect(audit, name).toBeGreaterThan(take);
      expect(fn, name).toContain("language plpgsql volatile security definer set search_path = ''");
    }
  });

  it("grant each write to authenticated only", () => {
    for (const name of CATALOGUE_WRITE_RPCS) {
      expect(a10).toMatch(
        new RegExp(
          `revoke execute on function public\\.${name}\\([^)]*\\)\\s+from public, anon, service_role;`,
        ),
      );
      expect(a10).toMatch(
        new RegExp(`grant\\s+execute on function public\\.${name}\\([^)]*\\)\\s+to authenticated;`),
      );
    }
  });

  it("match the sale statuses the database accepts", () => {
    const statuses: readonly SaleStatus[] = ["on_sale", "coming_soon"];
    expect(a10).toContain(`p_sale_status not in (${statuses.map((s) => `'${s}'`).join(", ")})`);
    expect(a10).toContain(`check (sale_status in (${statuses.map((s) => `'${s}'`).join(", ")}))`);
  });
});
