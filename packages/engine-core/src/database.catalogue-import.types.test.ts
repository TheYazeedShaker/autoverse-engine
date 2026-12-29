import { describe, expect, it } from "vitest";
import sql from "../../../supabase/migrations/20261231110000_catalogue_import.sql?raw";
import type {
  CatalogueImportStaffFunctions,
  CatalogueImportWorkerFunctions,
} from "./database.catalogue-import.types";

type All = CatalogueImportStaffFunctions & CatalogueImportWorkerFunctions;
const PARAMS = {
  admin_catalogue_links: ["p_model_id"],
  admin_catalogue_import_check: ["p_trace_id"],
  admin_catalogue_import: [],
  admin_catalogue_import_approve: ["p_id", "p_plan_name", "p_trace_id"],
  catalogue_import_snapshot: [],
  catalogue_import_store: ["p_id", "p_result"],
} as const satisfies { [K in keyof All]: readonly (keyof All[K]["Args"])[] };

describe("the import's function types (A11)", () => {
  it("name every public function the migration creates, with its parameters in order", () => {
    const created = [...sql.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/g)].map(
      ([, name, params]) => [
        name,
        (params ?? "")
          .split(",")
          .map((p) => p.trim().split(/\s+/)[0])
          .filter(Boolean),
      ],
    );
    expect(Object.fromEntries(created)).toEqual(PARAMS);
  });

  it("the owner's writes check the owner, then the rate limit, then the audit context", () => {
    for (const name of ["admin_catalogue_import_check", "admin_catalogue_import_approve"]) {
      const start = sql.indexOf(`function public.${name}(`);
      const body = sql.slice(start, sql.indexOf("end $fn$;", start));
      const order = [
        "app_auth.require_owner('w')",
        "app_auth.take_staff_write()",
        "app_auth.audit_context(p_trace_id)",
      ].map((call) => body.indexOf(call));
      expect(order.every((at) => at > 0)).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
    }
  });
});
