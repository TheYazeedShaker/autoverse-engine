import { describe, expect, it } from "vitest";
import sql from "../../../supabase/migrations/20261231480000_client_reports.sql?raw";
import {
  REPORT_LENGTHS,
  REPORT_LINES_MAX,
  type ClientReportReadFunctions,
} from "./database.client-reports.types";
import { REPORT_WRITE_RPCS, type DatabaseFunctions } from "./database.types";

type All = ClientReportReadFunctions & Pick<DatabaseFunctions, (typeof REPORT_WRITE_RPCS)[number]>;
const PARAMS = {
  admin_client_reports: ["p_month"],
  admin_client_report: ["p_org_id", "p_month"],
  admin_save_client_report: [
    "p_org_id",
    "p_month",
    "p_note",
    "p_lang",
    "p_expected_updated_at",
    "p_trace_id",
  ],
  admin_send_client_report: [
    "p_org_id",
    "p_month",
    "p_send_to",
    "p_subject",
    "p_lines",
    "p_figures_mark",
    "p_expected_updated_at",
    "p_trace_id",
  ],
  admin_settle_report_send: ["p_send_id", "p_arrived", "p_trace_id"],
  client_report_by_link: ["p_key"],
} as const satisfies { [K in keyof All]: readonly (keyof All[K]["Args"])[] };
const body = (name: string) => {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  return sql.slice(start, sql.indexOf("$fn$;", start));
};

describe("the functions of a client's monthly report", () => {
  it("are the migration's, with their parameters in order", () => {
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
  });

  it("follow the write pattern: who may, rate limit, then the audit context", () => {
    for (const name of REPORT_WRITE_RPCS) {
      const at = [
        // The owner and operations alone, of those who change clients.
        "perform app_auth.require_report_sender(s.role) from app_auth.require_staff('clients', 'w') s;",
        "perform app_auth.take_staff_write();",
        "perform app_auth.audit_context(p_trace_id);",
      ].map((step) => body(name).indexOf(step));
      expect(at.includes(-1), name).toBe(false);
      expect(
        [...at].sort((a, b) => a - b),
        name,
      ).toEqual(at);
    }
  });

  it("take the limits the types name", () => {
    expect(body("admin_save_client_report")).toContain(`> ${REPORT_LENGTHS.note} then`);
    const send = body("admin_send_client_report");
    expect(send).toContain(`between 1 and ${REPORT_LENGTHS.subject} `);
    expect(send).toContain(`between 1 and ${REPORT_LENGTHS.line} `);
    expect(send).toContain(`between 1 and ${REPORT_LINES_MAX}\n`);
  });

  it("give the link's reader no id, no address and nobody's name but the client's", () => {
    const link = body("client_report_by_link");
    expect(link).toMatch(/s\.key_ends_at > pg_catalog\.now\(\)/);
    expect(link.slice(0, link.indexOf("from accounts.report_sends"))).not.toMatch(
      /o\.id|sent_to|sent_by|asked_by|billing/,
    );
  });
});
