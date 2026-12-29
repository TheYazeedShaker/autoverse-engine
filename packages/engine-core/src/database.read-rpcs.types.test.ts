import { describe, expect, it } from "vitest";
import a5 from "../../../supabase/migrations/20261216120000_staff_read_wrappers.sql?raw";
import a8 from "../../../supabase/migrations/20261216180000_leads_expand.sql?raw";
import a10 from "../../../supabase/migrations/20261216220000_catalogue_expand.sql?raw";
import a6 from "../../../supabase/migrations/20261228180000_overview_reads.sql?raw";
import a9 from "../../../supabase/migrations/20261229100000_leads_inbox.sql?raw";
import a7b from "../../../supabase/migrations/20261229110000_staff_accounts.sql?raw";
import a15 from "../../../supabase/migrations/20261230100000_commercial_reads.sql?raw";
import a19b from "../../../supabase/migrations/20261230120000_analytics_gaps.sql?raw";
import a12 from "../../../supabase/migrations/20261231100000_catalogue_reads.sql?raw";
import carMarkets from "../../../supabase/migrations/20261231120000_analytics_car_markets.sql?raw";
import a12Sides from "../../../supabase/migrations/20261231130000_catalogue_sides.sql?raw";
import ngen from "../../../supabase/migrations/20261231170000_ngen_analytics.sql?raw";
import a22 from "../../../supabase/migrations/20261231180000_finance_exceptions.sql?raw";
import { INVOICES_MAX_LIMIT, INVOICES_MAX_OFFSET } from "./database.commercial-reads.types";
import { CATALOGUE_WRITE_RPCS, LEAD_WRITE_RPCS } from "./database.types";
import {
  ALERTS_MAX_LIMIT,
  AUDIT_LOG_MAX_LIMIT,
  LEADS_MAX_LIMIT,
  LEADS_MAX_OFFSET,
  LEGACY_LEADS_MAX_LIMIT,
  LEGACY_LEADS_MAX_OFFSET,
  NGEN_MAX_DAYS,
  READ_RPC_AREA,
  READ_RPC_MAX_DAYS,
  type DatabaseReadFunctions,
  type NgenAnalytics,
} from "./database.read-rpcs.types";

// The migrations that create the read RPCs, read as one text.
const migration = `${a5}\n${a8}\n${a10}\n${a6}\n${a9}\n${a7b}\n${a15}\n${a19b}\n${carMarkets}\n${a12}\n${a12Sides}\n${ngen}\n${a22}`;

// Every wrapper's parameters, in order, as the types name them. `satisfies` keeps this list and
// DatabaseReadFunctions' Args in step: a parameter added to or dropped from either fails typecheck.
const PARAMS = {
  admin_analytics_brand_daily: ["p_from", "p_to", "p_brand"],
  admin_analytics_period_totals: ["p_from", "p_to", "p_brand"],
  admin_analytics_hourly_opens: ["p_from", "p_to", "p_brand"],
  admin_analytics_weekday_hour_opens: ["p_from", "p_to", "p_brand", "p_model"],
  admin_analytics_car_names: [],
  admin_analytics_cars: [],
  admin_analytics_car_daily: ["p_from", "p_to", "p_brand", "p_model"],
  admin_analytics_lead_counts: ["p_from", "p_to", "p_brand"],
  admin_ngen_analytics: ["p_days", "p_org_id"],
  admin_ops_traffic: ["p_from", "p_to"],
  admin_ops_uptime: ["p_from", "p_to", "p_brand"],
  admin_ops_failing_streaks: ["p_min_fails", "p_brand"],
  admin_legacy_leads: ["p_from", "p_to", "p_brand", "p_limit", "p_offset"],
  admin_catalogue_crosswalk: ["p_brand_id", "p_model_id"],
  admin_configurator_config_versions: ["p_model_id"],
  admin_configurator_config: ["p_model_id", "p_version"],
  admin_catalogue_cars: [],
  admin_catalogue_car: ["p_model_id"],
  admin_catalogue_sides: ["p_model_id"],
  admin_leads: ["p_market", "p_type", "p_status", "p_from", "p_to", "p_limit", "p_offset"],
  admin_lead: ["p_id"],
  admin_ops_alerts: ["p_limit"],
  admin_staff_accounts: [],
  admin_role_matrix: [],
  admin_finance_invoice_totals: ["p_from", "p_to"],
  admin_finance_credit_summary: ["p_from", "p_to"],
  admin_finance_direct_costs: ["p_from", "p_to"],
  admin_finance_revenue_by_product: ["p_from", "p_to"],
  admin_finance_costs: ["p_from", "p_to"],
  admin_finance_exceptions: ["p_days"],
  admin_finance_fx_rates: [],
  admin_invoices: ["p_status", "p_org_id", "p_from", "p_to", "p_limit", "p_offset"],
  admin_invoice: ["p_id"],
  admin_clients: [],
  admin_client: ["p_org_id"],
  admin_plans: [],
  admin_price_book: [],
  admin_audit_log: ["p_from", "p_to", "p_actor", "p_kind", "p_before_id", "p_limit"],
} as const satisfies {
  [K in keyof DatabaseReadFunctions]: readonly (keyof DatabaseReadFunctions[K]["Args"])[];
};

/** The parameter names of `create or replace function public.<name>(...)` in the migration. */
function sqlParams(name: string): string[] {
  const start = migration.lastIndexOf(`create or replace function public.${name}(`);
  if (start === -1) return [];
  const open = migration.indexOf("(", start);
  const close = migration.indexOf(")", open);
  return migration
    .slice(open + 1, close)
    .split(",")
    .map((p) => p.trim().split(/\s+/)[0] ?? "")
    .filter((p) => p !== "");
}

describe("staff read RPC types (A5, A6, A7b, A8, A9, A10, A12, A15, A19b)", () => {
  it("name every wrapper the migration creates, with its parameters in order", () => {
    // A10's and A9's writes are typed in database.types.ts, each with its own test beside this one.
    // staff-admin's change_role is too (its own contract test checks it).
    const writes: readonly string[] = [
      ...CATALOGUE_WRITE_RPCS,
      ...LEAD_WRITE_RPCS,
      "staff_admin_change_role",
    ];
    // The public showroom's read is there too, replaced; it isn't a staff read. A function a later
    // migration replaces is there twice, and its last version is the one checked below.
    const created = [...migration.matchAll(/create or replace function public\.(\w+)\(/g)]
      .map((m) => m[1])
      .filter((name) => !writes.includes(name ?? "") && name !== "showroom_catalog");
    expect([...new Set(created)].sort()).toEqual(Object.keys(PARAMS).sort());
    for (const [name, params] of Object.entries(PARAMS)) {
      expect(sqlParams(name), name).toEqual([...params]);
    }
  });

  it("match each wrapper's area and day cap", () => {
    for (const [name, area] of Object.entries(READ_RPC_AREA)) {
      const start = migration.lastIndexOf(`create or replace function public.${name}(`);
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

  it("match N-Gen's days, and name every field of its answer", () => {
    expect(ngen).toContain(`p_days not between 1 and ${NGEN_MAX_DAYS}`);
    const fields = {
      groups: ["day", "org", "actor", "action", "tool", "size", "wide", "car", "n", "tokens"],
      failed: ["at", "org", "actor", "action", "reason"],
      clients: ["id", "name", "internal", "status", "ends", "week", "used", "left", "period_to"],
    } satisfies {
      [K in "groups" | "failed" | "clients"]: (keyof NgenAnalytics[K][number])[];
    };
    for (const [part, names] of Object.entries(fields)) {
      const start = ngen.indexOf(`'${part}', coalesce((`);
      const body = ngen
        .slice(start, ngen.indexOf("jsonb_array_elements", start))
        .split("|| case")[0];
      const built = [...(body ?? "").matchAll(/'(\w+)', (?:g|f|c|case)\b/g)].map((m) => m[1]);
      expect(built, part).toEqual(names);
    }
  });

  it("match the alerts' and the change log's row caps", () => {
    expect(a6).toContain(`p_limit not between 1 and ${ALERTS_MAX_LIMIT}`);
    expect(a6).toContain(`p_limit not between 1 and ${AUDIT_LOG_MAX_LIMIT}`);
  });

  it("match the new leads read's paging caps", () => {
    expect(a9).toContain(`p_limit not between 1 and ${LEADS_MAX_LIMIT}`);
    expect(a9).toContain(`p_offset not between 0 and ${LEADS_MAX_OFFSET}`);
  });

  it("match the invoices read's paging caps", () => {
    expect(a15).toContain(`p_limit not between 1 and ${INVOICES_MAX_LIMIT}`);
    expect(a15).toContain(`p_offset not between 0 and ${INVOICES_MAX_OFFSET}`);
  });

  it("match the legacy leads read's paging caps and source label", () => {
    expect(a8).toContain(`p_limit not between 1 and ${LEGACY_LEADS_MAX_LIMIT}`);
    expect(a8).toContain(`p_offset not between 0 and ${LEGACY_LEADS_MAX_OFFSET}`);
    expect(a8).toContain("select 'legacy-configurator'::text,");
    expect(a19b).toContain("select 'legacy-configurator'::text,");
  });
});
