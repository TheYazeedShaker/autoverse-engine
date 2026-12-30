import { describe, expect, it } from "vitest";
import sql from "../../../supabase/migrations/20261231210000_view_reads.sql?raw";
import {
  INTERIORS_MAX_DAYS,
  type AwsBudget,
  type ClientLimitRow,
  type InteriorRow,
  type LiveAnalytics,
  type ViewReadFunctions,
} from "./database.view-reads.types";

const ARGS: Record<keyof ViewReadFunctions, string> = {
  admin_analytics_interiors: "p_from date, p_to date, p_brand text, p_model text",
  admin_analytics_live: "",
  admin_finance_aws_budget: "",
  admin_client_support_access: "",
  admin_client_limits: "",
};
const INTERIORS: Record<keyof InteriorRow, string> = { interior: "text", opens: "bigint" };
const LIMITS: Record<keyof ClientLimitRow, string> = {
  org_id: "uuid",
  feature_key: "text",
  used: "bigint",
  allowed: "numeric",
};
const LIVE: Record<keyof LiveAnalytics, true> = {
  now: true,
  minutes_from: true,
  hours_from: true,
  newest: true,
  minutes: true,
  hours: true,
};
const BUDGET: Record<keyof NonNullable<AwsBudget["budget"]>, true> = {
  currency: true,
  amount: true,
  spent: true,
  forecast: true,
};
const columns = (of: Record<string, string>) =>
  Object.entries(of)
    .map((c) => c.join(" "))
    .join(", ");
const body = (name: string) => {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  return sql.slice(start, sql.indexOf("end $fn$;", start));
};

describe("the reads behind the last view items", () => {
  it("are the migration's five functions, with its arguments, columns and most days", () => {
    const created = [...sql.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/g)];
    expect(created.map(([, name, args]) => [name, args])).toEqual(Object.entries(ARGS));
    const tables = [...sql.matchAll(/^returns table \((.*)\)$/gm)].map((m) => m[1]);
    expect(tables).toEqual([columns(INTERIORS), columns(LIMITS)]);
    expect(sql).toContain(`check_read_range(p_from, p_to, ${INTERIORS_MAX_DAYS})`);
  });

  it("name every field of the two answers", () => {
    for (const key of Object.keys(LIVE))
      expect(body("admin_analytics_live")).toContain(`'${key}',`);
    for (const key of Object.keys(BUDGET))
      expect(body("admin_finance_aws_budget")).toContain(`'${key}',`);
  });
});
