import { describe, expect, it } from "vitest";
import a9 from "../../../supabase/migrations/20261229100000_leads_inbox.sql?raw";
import {
  LEAD_EXPORT_MAX,
  LEAD_NOTE_MAX_LENGTH,
  LEAD_WRITE_RPCS,
  type DatabaseFunctions,
} from "./database.types";

// The A9 lead writes, as DatabaseFunctions types them, against the migration that creates
// them. `satisfies` keeps this list and the Args in step: a parameter added to or dropped from
// either fails typecheck; the tests below fail when the SQL differs.
const PARAMS = {
  admin_reveal_lead_contact: ["p_id", "p_field", "p_trace_id"],
  admin_export_leads: ["p_market", "p_type", "p_status", "p_from", "p_to", "p_trace_id"],
  admin_set_lead_status: ["p_id", "p_status", "p_trace_id"],
  admin_add_lead_note: ["p_id", "p_note", "p_trace_id"],
} as const satisfies {
  [K in (typeof LEAD_WRITE_RPCS)[number]]: readonly (keyof DatabaseFunctions[K]["Args"])[];
};

/** The body of `create or replace function public.<name>(...)` up to its end. */
function body(name: string): string {
  const start = a9.indexOf(`create or replace function public.${name}(`);
  if (start === -1) return "";
  return a9.slice(start, a9.indexOf("end $fn$;", start));
}

/** The parameter names of `create or replace function public.<name>(...)`, in order. */
function sqlParams(name: string): string[] {
  const start = a9.indexOf(`create or replace function public.${name}(`);
  if (start === -1) return [];
  const open = a9.indexOf("(", start);
  const close = a9.indexOf(")", open);
  return a9
    .slice(open + 1, close)
    .split(",")
    .map((p) => p.trim().split(/\s+/)[0] ?? "")
    .filter((p) => p !== "");
}

describe("lead write RPC types (A9)", () => {
  it("name each write with its parameters in order", () => {
    expect([...LEAD_WRITE_RPCS].sort()).toEqual(Object.keys(PARAMS).sort());
    for (const [name, params] of Object.entries(PARAMS)) {
      expect(sqlParams(name), name).toEqual([...params]);
    }
  });

  it("follow the write pattern: leads area, rate limit, audit context, in that order", () => {
    for (const name of LEAD_WRITE_RPCS) {
      const fn = body(name);
      const staff = fn.indexOf("from app_auth.require_staff('leads', 'w')");
      const take = fn.indexOf("perform app_auth.take_staff_write();");
      const audit = fn.indexOf("perform app_auth.audit_context(p_trace_id);");
      expect(staff, name).toBeGreaterThan(-1);
      expect(take, name).toBeGreaterThan(staff);
      expect(audit, name).toBeGreaterThan(take);
      expect(fn, name).toContain("language plpgsql volatile security definer set search_path = ''");
    }
  });

  it("grant each write to authenticated only", () => {
    for (const name of LEAD_WRITE_RPCS) {
      expect(a9).toMatch(
        new RegExp(
          `revoke execute on function public\\.${name}\\([^)]*\\)\\s+from public, anon, service_role;`,
        ),
      );
      expect(a9).toMatch(
        new RegExp(`grant\\s+execute on function public\\.${name}\\([^)]*\\)\\s+to authenticated;`),
      );
    }
  });

  it("match the export's and the note's limits", () => {
    expect(body("admin_export_leads")).toContain(`v_max constant integer := ${LEAD_EXPORT_MAX};`);
    expect(body("admin_add_lead_note")).toContain(`not between 1 and ${LEAD_NOTE_MAX_LENGTH}`);
  });
});
