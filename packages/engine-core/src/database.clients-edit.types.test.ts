import { describe, expect, it } from "vitest";
import sql from "../../../supabase/migrations/20261231380000_clients_edit.sql?raw";
import { CLIENT_LENGTHS, type ClientEditReadFunctions } from "./database.clients-edit.types";
import {
  CLIENT_WRITE_RPCS,
  type ClientPeopleFunctions,
  type DatabaseFunctions,
} from "./database.types";

type All = ClientEditReadFunctions &
  Pick<DatabaseFunctions, (typeof CLIENT_WRITE_RPCS)[number]> &
  ClientPeopleFunctions;
const PARAMS = {
  admin_client_to_edit: ["p_org_id"],
  admin_add_client: ["p_fields", "p_trace_id"],
  admin_update_client: ["p_org_id", "p_changes", "p_expected_updated_at", "p_trace_id"],
  admin_archive_client: ["p_org_id", "p_typed_name", "p_expected_updated_at", "p_trace_id"],
  admin_bring_back_client: ["p_org_id", "p_expected_updated_at", "p_trace_id"],
  admin_add_client_brand: ["p_org_id", "p_brand_id", "p_market", "p_trace_id"],
  admin_change_client_brand_market: [
    "p_org_id",
    "p_brand_id",
    "p_market",
    "p_expected_market",
    "p_trace_id",
  ],
  admin_take_off_client_brand: ["p_org_id", "p_brand_id", "p_expected_market", "p_trace_id"],
  admin_set_brand_contact: [
    "p_org_id",
    "p_brand_id",
    "p_changes",
    "p_expected_updated_at",
    "p_trace_id",
  ],
  admin_set_client_person_role: [
    "p_org_id",
    "p_user_id",
    "p_role",
    "p_expected_role",
    "p_trace_id",
  ],
  admin_remove_client_person: ["p_org_id", "p_user_id", "p_expected_role", "p_trace_id"],
  client_people_invite: ["p_org_id", "p_email", "p_role", "p_trace_id"],
  client_people_resend: ["p_org_id", "p_user_id", "p_trace_id"],
} as const satisfies { [K in keyof All]: readonly (keyof All[K]["Args"])[] };
const body = (name: string) => {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  return sql.slice(start, sql.indexOf("end $fn$;", start));
};

describe("the functions that change a client", () => {
  it("are the migration's, with their parameters in order", () => {
    const created = [...sql.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/g)].map(
      ([, name, params]) => [name, (params ?? "").split(",").map((p) => p.trim().split(/\s+/)[0])],
    );
    expect(created).toEqual(Object.entries(PARAMS));
  });

  it("follow the write pattern: access, rate limit, audit context, then the arguments", () => {
    for (const name of Object.keys(PARAMS).filter((n) => n !== "admin_client_to_edit")) {
      const at = [
        "from app_auth.require_staff('clients', 'w');",
        "perform app_auth.take_staff_write();",
        "perform app_auth.audit_context(p_trace_id);",
        "app_auth.client_locked(",
      ]
        .filter((step) => name !== "admin_add_client" || !step.includes("client_locked"))
        .map((step) => body(name).indexOf(step));
      expect(at.includes(-1), name).toBe(false);
      expect(
        [...at].sort((a, b) => a - b),
        name,
      ).toEqual(at);
    }
    // The read holds people's addresses, so it is for who may change clients.
    expect(body("admin_client_to_edit")).toContain("app_auth.require_staff('clients', 'w')");
  });

  it("know the database's longest texts", () => {
    const found = [...sql.matchAll(/clean_fields\(p_\w+, '(\{[^']+\})'\)/g)].map(
      (m) => JSON.parse(m[1]!) as Record<string, number>,
    );
    expect(found).toHaveLength(3);
    for (const spec of found)
      for (const [field, max] of Object.entries(spec))
        if (field !== "currency")
          expect(max, field).toBe(CLIENT_LENGTHS[field as keyof typeof CLIENT_LENGTHS]);
  });
});
