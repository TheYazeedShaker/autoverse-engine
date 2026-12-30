import { describe, expect, it } from "vitest";
import work from "../../../supabase/migrations/20261231240000_daily_work.sql?raw";
import exported from "../../../supabase/migrations/20261231340000_older_leads_export.sql?raw";
import {
  ALERTS_MARK_MAX,
  LEGACY_LEAD_STATUSES,
  type DailyWorkReadFunctions,
  type LegacyLead,
  type LegacyLeadTimelineRow,
} from "./database.daily-work.types";
import {
  DAILY_WORK_WRITE_RPCS,
  LEAD_EXPORT_MAX,
  LEAD_NOTE_MAX_LENGTH,
  type DatabaseFunctions,
} from "./database.types";

const sql = work + exported;
type All = DailyWorkReadFunctions & Pick<DatabaseFunctions, (typeof DAILY_WORK_WRITE_RPCS)[number]>;
// `satisfies` keeps this list and the Args in step; the tests fail when the SQL differs.
const PARAMS = {
  admin_legacy_lead: ["p_id"],
  admin_reveal_legacy_lead_contact: ["p_id", "p_field", "p_trace_id"],
  admin_set_legacy_lead_status: ["p_id", "p_status", "p_expected_status", "p_trace_id"],
  admin_add_legacy_lead_note: ["p_id", "p_note", "p_trace_id"],
  admin_mark_alerts_read: ["p_ids", "p_trace_id"],
  admin_export_legacy_leads: ["p_ids", "p_trace_id"],
} as const satisfies { [K in keyof All]: readonly (keyof All[K]["Args"])[] };

const FIELDS: Record<keyof LegacyLead | keyof LegacyLeadTimelineRow, true> = {
  id: true,
  created_at: true,
  brand_id: true,
  model_id: true,
  trim_name: true,
  colour: true,
  type: true,
  status: true,
  full_name: true,
  phone_masked: true,
  email_masked: true,
  city: true,
  preferred_date: true,
  source_host: true,
  answers: true,
  answers_withheld: true,
  can_work: true,
  can_reveal: true,
  timeline: true,
  at: true,
  event: true,
  from: true,
  to: true,
  note: true,
  note_withheld: true,
  actor_name: true,
};
const body = (name: string) => {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  return sql.slice(start, sql.indexOf("$fn$;", start));
};

describe("the older requests' and the alerts' functions", () => {
  it("export at most what the new leads' does", () => {
    expect(body("admin_export_legacy_leads")).toContain(
      `v_max constant integer := ${LEAD_EXPORT_MAX};`,
    );
  });

  it("are the migration's, with their parameters in order", () => {
    const created = [...sql.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/g)].map(
      ([, name, params]) => [name, (params ?? "").split(",").map((p) => p.trim().split(/\s+/)[0])],
    );
    expect(created).toEqual(Object.entries(PARAMS));
  });

  it("follow the write pattern: access, rate limit, audit context, then the arguments", () => {
    for (const name of DAILY_WORK_WRITE_RPCS) {
      const fn = body(name);
      const at = [
        "from app_auth.require_staff('",
        "perform app_auth.take_staff_write();",
        "perform app_auth.audit_context(p_trace_id);",
        "raise exception",
      ].map((step) => fn.indexOf(step));
      expect(at.includes(-1), name).toBe(false);
      expect(
        [...at].sort((a, b) => a - b),
        name,
      ).toEqual(at);
      expect(fn).toContain("language plpgsql volatile security definer set search_path = ''");
    }
  });

  it("answer with the fields, the words and the limits the types name", () => {
    for (const key of Object.keys(FIELDS))
      expect(body("admin_legacy_lead"), key).toContain(`'${key}'`);
    expect(body("admin_set_legacy_lead_status")).toContain(
      `array[${LEGACY_LEAD_STATUSES.map((s) => `'${s}'`).join(", ")}]`,
    );
    expect(body("admin_add_legacy_lead_note")).toContain(`between 1 and ${LEAD_NOTE_MAX_LENGTH}`);
    expect(body("admin_mark_alerts_read")).toContain(`between 1 and ${ALERTS_MARK_MAX}`);
  });
});
