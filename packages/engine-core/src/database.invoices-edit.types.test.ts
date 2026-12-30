import { describe, expect, it } from "vitest";
import sql from "../../../supabase/migrations/20261231400000_invoices_edit.sql?raw";
import {
  INVOICE_LENGTHS,
  INVOICE_LINES_MAX,
  INVOICE_LINE_KINDS,
  INVOICE_PRICE_MAX,
  INVOICE_QUANTITY_MAX,
  PAYMENT_METHODS,
  type InvoiceEditReadFunctions,
} from "./database.invoices-edit.types";
import { INVOICE_WRITE_RPCS, type DatabaseFunctions } from "./database.types";

type All = InvoiceEditReadFunctions & Pick<DatabaseFunctions, (typeof INVOICE_WRITE_RPCS)[number]>;
const SEEN = ["p_expected_updated_at", "p_trace_id"] as const;
const PARAMS = {
  admin_invoice_form: [],
  admin_invoice_to_edit: ["p_id"],
  admin_save_invoice: [
    "p_id",
    "p_org_id",
    "p_currency",
    "p_issue_date",
    "p_due_date",
    "p_period_from",
    "p_period_to",
    "p_tax_rate",
    "p_notes",
    "p_lines",
    ...SEEN,
  ],
  admin_void_invoice: ["p_id", "p_typed_number", "p_reason", ...SEEN],
  admin_record_payment: [
    "p_invoice_id",
    "p_amount",
    "p_paid_on",
    "p_method",
    "p_reference",
    "p_note",
    ...SEEN,
  ],
  admin_void_payment: ["p_id", "p_reason", ...SEEN],
  admin_send_invoice: ["p_id", "p_typed_number", "p_send_to", ...SEEN],
  admin_settle_invoice_send: ["p_send_id", "p_arrived", "p_trace_id"],
  admin_ask_money_run: ["p_trace_id"],
} as const satisfies { [K in keyof All]: readonly (keyof All[K]["Args"])[] };
const body = (name: string) => {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  return sql.slice(start, sql.indexOf("end $fn$;", start));
};
const quoted = (list: readonly string[]) => list.map((x) => `'${x}'`).join(", ");

describe("the functions that change an invoice", () => {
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

  it("follow the write pattern: access, rate limit, then the audit context", () => {
    for (const name of INVOICE_WRITE_RPCS) {
      const at = [
        "from app_auth.require_staff('finance', 'w');",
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

  it("take a number only through the function the current admin uses, and delete nothing", () => {
    expect(sql.match(/accounts\.open_invoice\(p_org_id/g)).toHaveLength(1);
    expect(sql).not.toMatch(
      /insert into accounts\.invoices\b|insert into accounts\.invoice_counters/,
    );
    expect(sql).not.toMatch(/\bdelete from\b/);
  });

  it("take the lists and the limits the types name", () => {
    const save = body("admin_save_invoice");
    expect(save).toContain(`not in (${quoted(INVOICE_LINE_KINDS)})`);
    expect(save).toContain(`not between 1 and ${INVOICE_LINES_MAX} `);
    expect(save).toContain(`> ${INVOICE_QUANTITY_MAX}`);
    expect(save).toContain(`> ${INVOICE_PRICE_MAX}`);
    expect(save).toContain(`'notes', ${INVOICE_LENGTHS.notes}`);
    expect(save).toContain(`': description', ${INVOICE_LENGTHS.line}`);
    const pay = body("admin_record_payment");
    expect(pay).toContain(`not in (${quoted(PAYMENT_METHODS)})`);
    expect(pay).toContain(`'reference', ${INVOICE_LENGTHS.reference}`);
    for (const name of ["admin_void_invoice", "admin_void_payment"])
      expect(body(name)).toContain(`'reason', ${INVOICE_LENGTHS.reason}`);
  });
});
