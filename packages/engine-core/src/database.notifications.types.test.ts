import { describe, expect, it } from "vitest";
import sql from "../../../supabase/migrations/20261231320000_role_notifications.sql?raw";
import { NOTIFICATIONS_MAX, type NotificationRow } from "./database.notifications.types";

const COLUMNS: Record<keyof NotificationRow, string> = {
  key: "text",
  kind: "text",
  at: "timestamptz",
  urgent: "boolean",
  read: "boolean",
  lead: "text",
  model_id: "uuid",
  brand: "text",
  car: "text",
  market: "text",
  lead_type: "text",
  city: "text",
  org_id: "uuid",
  client: "text",
  tokens_left: "numeric",
  until: "date",
  renews: "boolean",
  invoice_number: "text",
  changed_since: "boolean",
};
const body = (name: string) => {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  return sql.slice(start, sql.indexOf("$fn$;", start));
};

describe("the bell's notifications", () => {
  it("come with the migration's columns, in order, and its limit", () => {
    const columns = Object.entries(COLUMNS).map((c) => c.join(" "));
    expect(body("admin_notifications").replace(/\s+/g, " ")).toContain(
      `returns table ( ${columns.join(", ")})`,
    );
    expect(body("admin_notifications")).toContain(`limit ${NOTIFICATIONS_MAX};`);
    expect(body("admin_mark_notifications_read")).toContain(`between 1 and ${NOTIFICATIONS_MAX}`);
  });

  it("are marked after access, the rate limit and the audit context", () => {
    const at = [
      "from app_auth.require_staff('overview', 'r') s;",
      "perform app_auth.take_staff_write();",
      "perform app_auth.audit_context(p_trace_id);",
      "raise exception",
    ].map((step) => body("admin_mark_notifications_read").indexOf(step));
    expect(at.includes(-1)).toBe(false);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("the server's have no column for who asked", () => {
    expect(body("server_urgent_notices")).not.toMatch(/name|phone|email/);
  });
});
