import { describe, expect, it } from "vitest";
import sql from "../../../supabase/migrations/20261231190000_system_reads.sql?raw";
import type {
  OpenProblemRow,
  SystemReadFunctions,
  UptimeDailyRow,
} from "./database.system-reads.types";

const ARGS: Record<keyof SystemReadFunctions, string> = {
  admin_ops_open_problems: "",
  admin_ops_uptime_daily: "p_days integer default 14",
  admin_ops_alert_settings: "",
  admin_ngen_sign_ins: "p_days integer default 7",
};
const OPEN: Record<keyof OpenProblemRow, string> = {
  id: "bigint",
  at: "timestamptz",
  kind: "text",
  brand_id: "text",
  model_id: "text",
};
const DAILY: Record<keyof UptimeDailyRow, string> = {
  brand_id: "text",
  model_id: "text",
  days: "jsonb",
};
const columns = (of: Record<string, string>) =>
  Object.entries(of)
    .map((c) => c.join(" "))
    .join(", ");

describe("the System page's reads", () => {
  it("are the migration's four functions, with its arguments and columns", () => {
    const created = [...sql.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/g)];
    expect(created.map(([, name, args]) => [name, args])).toEqual(Object.entries(ARGS));
    const tables = [...sql.matchAll(/^returns table \((.*)\)$/gm)].map((m) => m[1]);
    expect(tables).toEqual([columns(OPEN), columns(DAILY)]);
  });
});
