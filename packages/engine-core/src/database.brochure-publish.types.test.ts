import { describe, expect, it } from "vitest";
import sql from "../../../supabase/migrations/20261231500000_brochure_publish.sql?raw";
import {
  AGREEMENT_LENGTHS,
  type BrochurePublishReadFunctions,
} from "./database.brochure-publish.types";
import { BROCHURE_WRITE_RPCS, type DatabaseFunctions } from "./database.types";

type All = BrochurePublishReadFunctions &
  Pick<DatabaseFunctions, (typeof BROCHURE_WRITE_RPCS)[number]>;
const PARAMS = {
  admin_brochure: ["p_brand_id", "p_market", "p_model_id"],
  admin_brochures_offline: [],
  admin_request_brochure_publish: [
    "p_brand_id",
    "p_market",
    "p_model_id",
    "p_action",
    "p_fingerprint",
    "p_version",
    "p_agreed_by",
    "p_agreed_on",
    "p_agreement_kept_at",
    "p_expected_updated_at",
    "p_trace_id",
  ],
  admin_take_down_brochure: [
    "p_brand_id",
    "p_market",
    "p_model_id",
    "p_offline",
    "p_page_brand",
    "p_expected_updated_at",
    "p_trace_id",
  ],
} as const satisfies { [K in keyof All]: readonly (keyof All[K]["Args"])[] };
const body = (name: string) => {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  return sql.slice(start, sql.indexOf("$fn$;", start));
};

describe("the functions of publishing a brochure", () => {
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

  it("follow the write pattern: the owner and operations, rate limit, then the audit context", () => {
    for (const name of BROCHURE_WRITE_RPCS) {
      const at = [
        "v_actor := app_auth.require_brochure_publisher();",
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

  it("take the limits the types name, and never publish without the client's agreement", () => {
    const ask = body("admin_request_brochure_publish");
    expect(ask).toContain(`between 2 and ${AGREEMENT_LENGTHS.agreed_by} then`);
    expect(ask).toContain(`between 3 and ${AGREEMENT_LENGTHS.kept_at} then`);
    expect(ask).toContain("if not app_auth.brochure_agreed(p_brand_id, p_market) or");
    expect(ask).not.toMatch(/(insert into|update) brochures\.published/);
  });

  it("tell who agreed to the owner and operations alone", () => {
    expect(body("admin_brochure")).toMatch(
      /'agreed_by'[\s\S]{0,260}where v_role in \('superadmin', 'ops'\) and/,
    );
  });
});
