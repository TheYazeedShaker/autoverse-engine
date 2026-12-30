import { describe, expect, it } from "vitest";
import sql from "../../../supabase/migrations/20261231260000_alert_emails.sql?raw";
import kindsSql from "../../../supabase/migrations/20261231320000_role_notifications.sql?raw";
import { ALERT_KINDS } from "./database.alert-emails.types";
import { ALERT_EMAIL_WRITE_RPCS, type DatabaseFunctions } from "./database.types";

type All = Pick<DatabaseFunctions, (typeof ALERT_EMAIL_WRITE_RPCS)[number]>;
const PARAMS = {
  admin_save_alert_recipient: ["p_address", "p_on", "p_kinds", "p_expected", "p_trace_id"],
  admin_remove_alert_recipient: ["p_address", "p_expected", "p_trace_id"],
  admin_set_alert_kind: ["p_kind", "p_on", "p_expected_on", "p_trace_id"],
  admin_pause_alert_emails: [
    "p_paused",
    "p_until",
    "p_expected_paused",
    "p_expected_until",
    "p_trace_id",
  ],
} as const satisfies { [K in keyof All]: readonly (keyof All[K]["Args"])[] };
const body = (name: string, from = sql) => {
  const start = from.indexOf(`create or replace function ${name}(`);
  return from.slice(start, from.indexOf("$fn$;", start));
};

describe("the alert emails' functions", () => {
  it("are the migration's, with their parameters in order", () => {
    const created = [...sql.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/g)].map(
      ([, name, params]) => [name, (params ?? "").split(",").map((p) => p.trim().split(/\s+/)[0])],
    );
    expect(created).toEqual(Object.entries(PARAMS));
  });

  it("follow the write pattern: access, rate limit, audit context, then the arguments", () => {
    for (const name of ALERT_EMAIL_WRITE_RPCS) {
      const fn = body(`public.${name}`);
      const at = [
        "from app_auth.require_staff('system', 'w');",
        "perform app_auth.take_staff_write();",
        "perform app_auth.audit_context(p_trace_id);",
        "errcode = '22023'",
      ].map((step) => fn.indexOf(step));
      expect(at.includes(-1), name).toBe(false);
      expect(
        [...at].sort((a, b) => a - b),
        name,
      ).toEqual(at);
      expect(fn.includes("app_auth.can_read('staff')"), name).toBe(name.endsWith("_recipient"));
    }
  });

  it("know the kinds the types name, in their order", () => {
    const kinds = [...body("app_auth.alert_kinds", kindsSql).matchAll(/'(\w+)'/g)].map((m) => m[1]);
    expect(kinds).toEqual([...ALERT_KINDS]);
  });
});
