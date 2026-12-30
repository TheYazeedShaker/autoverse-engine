import { describe, expect, it } from "vitest";
import sql from "../../../supabase/migrations/20261231390000_contracts_edit.sql?raw";
import {
  CHARGE_KINDS,
  CHARGE_QUANTITY_MAX,
  CONTRACT_LENGTHS,
  CONTRACT_STATUSES_TO_SET,
  TOPUP_TOKENS_MAX,
  type ContractEditReadFunctions,
} from "./database.contracts-edit.types";
import { CONTRACT_WRITE_RPCS, type DatabaseFunctions } from "./database.types";

type All = ContractEditReadFunctions &
  Pick<DatabaseFunctions, (typeof CONTRACT_WRITE_RPCS)[number]>;
const PARAMS = {
  admin_contract_to_edit: ["p_org_id"],
  admin_save_contract: [
    "p_org_id",
    "p_fields",
    "p_expected_state",
    "p_confirmed",
    "p_preview",
    "p_trace_id",
  ],
  admin_end_contract: [
    "p_org_id",
    "p_typed_name",
    "p_expected_state",
    "p_confirmed",
    "p_preview",
    "p_trace_id",
  ],
  admin_save_charge: ["p_org_id", "p_id", "p_fields", "p_expected_state", "p_trace_id"],
  admin_remove_charge: ["p_org_id", "p_id", "p_expected_state", "p_trace_id"],
  admin_save_exception: [
    "p_org_id",
    "p_key",
    "p_value",
    "p_reason",
    "p_expires_on",
    "p_expected_state",
    "p_confirmed",
    "p_preview",
    "p_trace_id",
  ],
  admin_end_exception: [
    "p_org_id",
    "p_key",
    "p_expected_state",
    "p_confirmed",
    "p_preview",
    "p_trace_id",
  ],
  admin_add_topup: [
    "p_org_id",
    "p_tokens",
    "p_price",
    "p_bought_on",
    "p_expires_on",
    "p_note",
    "p_expected_state",
    "p_confirmed",
    "p_preview",
    "p_trace_id",
  ],
  admin_correct_topup: [
    "p_org_id",
    "p_id",
    "p_tokens",
    "p_price",
    "p_reason",
    "p_expected_state",
    "p_confirmed",
    "p_preview",
    "p_trace_id",
  ],
} as const satisfies { [K in keyof All]: readonly (keyof All[K]["Args"])[] };
const body = (name: string) => {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  return sql.slice(start, sql.indexOf("end $fn$;", start));
};
const quoted = (list: readonly string[]) => list.map((x) => `'${x}'`).join(", ");

describe("the functions that change a client's contract", () => {
  it("are the migration's, with their parameters in order", () => {
    const created = [...sql.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/g)].map(
      ([, name, params]) => [name, (params ?? "").split(",").map((p) => p.trim().split(/\s+/)[0])],
    );
    expect(created).toEqual(Object.entries(PARAMS));
  });

  it("follow the write pattern: access, rate limit, audit context, then the client", () => {
    for (const name of CONTRACT_WRITE_RPCS) {
      const at = [
        "from app_auth.require_staff('",
        "perform app_auth.take_staff_write();",
        "perform app_auth.audit_context(p_trace_id);",
        "app_auth.contract_client_locked(p_org_id, p_expected_state)",
      ].map((step) => body(name).indexOf(step));
      expect(at.includes(-1), name).toBe(false);
      expect(
        [...at].sort((a, b) => a - b),
        name,
      ).toEqual(at);
    }
  });

  it("undo a preview, and check what was said yes to before they answer", () => {
    for (const name of CONTRACT_WRITE_RPCS.filter((n) => !n.endsWith("_charge"))) {
      expect(body(name), name).toContain("raise exception 'preview' using errcode = 'PV200'");
      expect(body(name), name).toContain(
        "perform app_auth.check_confirmed(v_effect, p_confirmed);",
      );
    }
  });

  it("take the lists and the limits the types name", () => {
    expect(body("admin_save_contract")).toContain(`not in (${quoted(CONTRACT_STATUSES_TO_SET)})`);
    expect(body("admin_save_charge")).toContain(`not in (${quoted(CHARGE_KINDS)})`);
    expect(body("admin_save_charge")).toContain(`from 1 to ${CHARGE_QUANTITY_MAX}`);
    expect(body("admin_save_charge")).toContain(`> ${CONTRACT_LENGTHS.charge} `);
    for (const [name, says] of [
      ["admin_save_contract", `at most ${CONTRACT_LENGTHS.notes} characters`],
      ["admin_save_exception", `at most ${CONTRACT_LENGTHS.exception_reason} characters`],
      ["admin_add_topup", `at most ${CONTRACT_LENGTHS.topup_note} characters`],
      ["admin_correct_topup", `at most ${CONTRACT_LENGTHS.topup_reason} characters`],
      ["admin_add_topup", `from 1 to ${TOPUP_TOKENS_MAX}`],
    ] as const)
      expect(body(name)).toContain(says);
  });
});
