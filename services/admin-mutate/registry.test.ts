import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CLIENT_LENGTHS as DB_CLIENT_LENGTHS } from "../../packages/engine-core/src/database.clients-edit.types.ts";
import {
  CHARGE_QUANTITY_MAX as DB_CHARGE_QUANTITY,
  CONTRACT_LENGTHS as DB_CONTRACT_LENGTHS,
  TOPUP_TOKENS_MAX as DB_TOPUP_TOKENS,
} from "../../packages/engine-core/src/database.contracts-edit.types.ts";
import {
  CAR_SETTINGS_MAX_BYTES,
  LEAD_EXPORT_MAX as DB_EXPORT_MAX,
  LEAD_NOTE_MAX_LENGTH as DB_NOTE_MAX,
  LINK_CHECKS_MAX as DB_LINK_CHECKS,
  LINK_LENGTHS as DB_LINK_LENGTHS,
  STAFF_NAME_MAX as DB_NAME_MAX,
} from "../../packages/engine-core/src/database.types.ts";
import {
  ACTIONS,
  ALERTS_MARK_MAX,
  CAR_NAME_MAX,
  ACTION_NAMES,
  CLIENT_LENGTHS,
  CHARGE_QUANTITY_MAX,
  CONTRACT_LENGTHS,
  LEAD_EXPORT_MAX,
  LEAD_NOTE_MAX_LENGTH,
  LINK_CHECKS_MAX,
  LINK_LENGTHS,
  PROBLEMS_CHANGE_MAX,
  ALERT_KINDS,
  NOTIFICATIONS_MARK_MAX,
  prepare,
  SOFT_DELETE_AREA,
  TOPUP_TOKENS_MAX,
  STAFF_NAME_MAX,
  type ActionName,
} from "./registry.ts";

const ID = "11111111-2222-3333-4444-555555555555";
const ORG = "66666666-7777-8888-9999-000000000000";
const ID_OF_TRIM = "22222222-3333-4444-5555-666666666666";
const TRACE = "trace-0001-abcd";
/** As PostgREST writes a time: microseconds, and the zone as an offset. */
const SEEN = "2026-12-30T01:02:03.456789+00:00";
const MARKET_ACTIONS = [
  "add_car_market",
  "set_car_market_configurator",
  "remove_car_market",
  "add_brand_market",
  "remove_brand_market",
] as const;
const PRICE = {
  trim_id: ID_OF_TRIM,
  market: "QX",
  expected_updated_at: null,
  amount: 1000.5,
  on_request: false,
  is_official: false,
  source_url: "https://dealer.example.com/a?b=1",
  seen_on: "2026-12-31",
};

function ok(action: ActionName, input: unknown) {
  const result = prepare(action, input, "input");
  if (!result.ok) throw new Error(JSON.stringify(result.issues));
  return result.call;
}

function issues(action: ActionName, input: unknown) {
  const result = prepare(action, input, "input");
  if (result.ok) throw new Error("expected a validation failure");
  return result.issues;
}

describe("soft_delete and restore", () => {
  it.each(["soft_delete", "restore"] as const)("%s maps to its RPC with the trace id", (action) => {
    const call = ok(action, { entity: "model", id: ID });
    expect(call.rpc).toBe(`admin_${action}`);
    expect(call.access).toBe("w");
    expect(call.area).toBe("catalogue");
    expect(call.args(TRACE)).toEqual({ p_entity: "model", p_id: ID, p_trace_id: TRACE });
    expect(call.logIds).toEqual({ entity: "model", id: ID });
    expect(ok(action, { entity: "brand", id: ID }).area).toBe("clients");
  });

  it.each(["soft_delete", "restore"] as const)("%s refuses bad input with field messages", (a) => {
    expect(issues(a, { entity: "trim", id: ID })).toEqual([
      { path: "input.entity", message: "entity must be brand or model" },
    ]);
    expect(issues(a, { entity: "brand", id: "not-a-uuid" })).toEqual([
      { path: "input.id", message: "id must be a UUID" },
    ]);
    expect(issues(a, { entity: "brand" })[0]?.path).toBe("input.id");
    // Unknown keys are refused, never passed through.
    expect(issues(a, { entity: "brand", id: ID, deleted_by: ID })[0]?.path).toBe("input");
    expect(issues(a, null).length).toBeGreaterThan(0);
  });
});

const CLIENT_SAMPLES = {
  add_client: { name: "A", billing_email: "a@b.test" },
  update_client: {
    organisation_id: ORG,
    changes: { country: "Land" },
    expected_updated_at: SEEN,
  },
  archive_client: { organisation_id: ORG, typed_name: "A", expected_updated_at: SEEN },
  bring_back_client: { organisation_id: ORG, expected_updated_at: SEEN },
  add_client_brand: { organisation_id: ORG, brand_id: "b", market: null },
  change_client_brand_market: {
    organisation_id: ORG,
    brand_id: "b",
    market: "eg",
    expected_market: null,
  },
  take_off_client_brand: { organisation_id: ORG, brand_id: "b", expected_market: "eg" },
  set_brand_contact: {
    organisation_id: ORG,
    brand_id: "b",
    changes: { contact_name: "P" },
    expected_updated_at: null,
  },
  set_client_person_role: {
    organisation_id: ORG,
    user_id: ID,
    role: "viewer",
    expected_role: "owner",
  },
  remove_client_person: { organisation_id: ORG, user_id: ID, expected_role: "viewer" },
} as const;

describe("clients", () => {
  it("send only the fields that were changed, and log no name, address or note", () => {
    expect(ok("update_client", CLIENT_SAMPLES.update_client).args(TRACE)).toEqual({
      p_org_id: ORG,
      p_changes: { country: "Land" },
      p_expected_updated_at: SEEN,
      p_trace_id: TRACE,
    });
    expect(ok("add_client", CLIENT_SAMPLES.add_client).logIds).toEqual({});
    expect(ok("archive_client", CLIENT_SAMPLES.archive_client).logIds).toEqual({
      organisation_id: ORG,
    });
    expect(ok("remove_client_person", CLIENT_SAMPLES.remove_client_person).logIds).toEqual({
      organisation_id: ORG,
      user_id: ID,
    });
    expect(CLIENT_LENGTHS).toEqual(DB_CLIENT_LENGTHS);
  });

  it("refuse nothing to save, a field that isn't on the form, and a bad one", () => {
    const change = (changes: unknown) =>
      issues("update_client", { ...CLIENT_SAMPLES.update_client, changes })[0];
    expect(change({})).toEqual({ path: "input.changes", message: "nothing to save" });
    expect(change({ status: "ended" })?.path).toBe("input.changes");
    expect(change({ name: " " })?.message).toBe("a client needs a name");
    expect(change({ country: "a\nb" })?.message).toBe("country must be on one line");
    expect(change({ billing_email: "nobody" })?.path).toBe("input.changes.billing_email");
    expect(change({ notes: "x".repeat(2001) })?.path).toBe("input.changes.notes");
    const fine = { notes: "a\nb", billing_email: "" };
    ok("update_client", { ...CLIENT_SAMPLES.update_client, changes: fine });
  });

  it("need what the screen showed: a missing one never counts as null", () => {
    for (const [action, key] of [
      ["update_client", "expected_updated_at"],
      ["archive_client", "expected_updated_at"],
      ["bring_back_client", "expected_updated_at"],
      ["add_client_brand", "market"],
      ["change_client_brand_market", "expected_market"],
      ["take_off_client_brand", "expected_market"],
      ["set_brand_contact", "expected_updated_at"],
      ["set_client_person_role", "expected_role"],
      ["remove_client_person", "expected_role"],
    ] as const)
      expect(issues(action, { ...CLIENT_SAMPLES[action], [key]: undefined })[0]?.path).toBe(
        `input.${key}`,
      );
  });
});

const STATE = "0123456789abcdef0123456789abcdef";
const CHANGE = { organisation_id: ORG, expected_state: STATE, confirmed: null, preview: true };
const CONTRACT_SAMPLES = {
  save_contract: { ...CHANGE, changes: { ends_on: null } },
  end_contract: { ...CHANGE, typed_name: "A" },
  save_charge: {
    organisation_id: ORG,
    expected_state: STATE,
    id: null,
    changes: { kind: "addon", label: "A" },
  },
  remove_charge: { organisation_id: ORG, expected_state: STATE, id: 7 },
  save_exception: { ...CHANGE, key: "a.b", value: null, reason: "R", expires_on: null },
  end_exception: { ...CHANGE, key: "a.b" },
  add_topup: { ...CHANGE, tokens: 10, price: 0, bought_on: null, expires_on: null, note: null },
  correct_topup: { ...CHANGE, id: 7, tokens: 10, price: 0, reason: "R" },
} as const;

describe("a client's contract", () => {
  it("send what was confirmed and whether it is a preview, and log no amount, name or note", () => {
    const save = { ...CONTRACT_SAMPLES.save_contract, confirmed: STATE, preview: false };
    expect(ok("save_contract", save).args(TRACE)).toEqual({
      p_org_id: ORG,
      p_fields: { ends_on: null },
      p_expected_state: STATE,
      p_confirmed: STATE,
      p_preview: false,
      p_trace_id: TRACE,
    });
    expect(ok("end_contract", CONTRACT_SAMPLES.end_contract).logIds).toEqual({
      organisation_id: ORG,
      preview: "true",
    });
    expect(ok("correct_topup", CONTRACT_SAMPLES.correct_topup).logIds).toEqual({
      organisation_id: ORG,
      preview: "true",
      id: "7",
    });
    expect(CONTRACT_LENGTHS).toEqual(DB_CONTRACT_LENGTHS);
    expect([TOPUP_TOKENS_MAX, CHARGE_QUANTITY_MAX]).toEqual([DB_TOPUP_TOKENS, DB_CHARGE_QUANTITY]);
  });

  it("never take a missing yes, or a missing state, for one", () => {
    for (const [action, sample] of Object.entries(CONTRACT_SAMPLES))
      for (const key of ["expected_state", "confirmed", "preview"].filter((k) => k in sample))
        expect(issues(action as ActionName, { ...sample, [key]: undefined })[0]?.path).toBe(
          `input.${key}`,
        );
    expect(
      issues("add_topup", { ...CONTRACT_SAMPLES.add_topup, expires_on: undefined })[0]?.path,
    ).toBe("input.expires_on");
  });

  it("refuse nothing to save, an ending by hand, and amounts and tokens that can't be", () => {
    const contract = (changes: unknown) =>
      issues("save_contract", { ...CONTRACT_SAMPLES.save_contract, changes })[0];
    expect(contract({})).toEqual({ path: "input.changes", message: "nothing to save" });
    expect(contract({ status: "ended" })?.path).toBe("input.changes.status");
    expect(contract({ currency: "USD" })?.path).toBe("input.changes");
    expect(contract({ price: 1.005 })?.message).toBe("price must have at most 2 decimals");
    expect(contract({ starts_on: null })?.path).toBe("input.changes.starts_on");
    for (const tokens of [0, -1, 1.5, TOPUP_TOKENS_MAX + 1])
      expect(issues("add_topup", { ...CONTRACT_SAMPLES.add_topup, tokens })[0]?.path).toBe(
        "input.tokens",
      );
    expect(
      issues("save_exception", { ...CONTRACT_SAMPLES.save_exception, reason: " " })[0]?.message,
    ).toBe("a reason is required");
    expect(
      issues("save_charge", { ...CONTRACT_SAMPLES.save_charge, changes: { label: "a\nb" } })[0]
        ?.message,
    ).toBe("label must be on one line");
  });
});

describe("unusual activity", () => {
  it("names its rows, 1 to 200 of them, and logs only which one or how many", () => {
    expect(ok("solve_problem", { id: 7 }).logIds).toEqual({ id: "7" });
    expect(issues("solve_problem", { id: "7" })[0]?.path).toBe("input.id");
    for (const action of ["put_away_problems", "bring_back_problems"] as const) {
      expect(ok(action, { ids: [3, 4] }).logIds).toEqual({ problems: "2" });
      for (const ids of [
        [],
        Array.from({ length: PROBLEMS_CHANGE_MAX + 1 }, (_, i) => i + 1),
        "all",
      ])
        expect(issues(action, { ids })).toHaveLength(1);
    }
  });
});

describe("alert emails", () => {
  const seen = { on: true, kinds: ["unusual"] };
  it("an address is checked, sent in small letters and never logged", () => {
    const input = { address: " Some@One.test ", on: false, kinds: ["unusual"], expected: seen };
    const call = ok("save_alert_recipient", input);
    expect(call.args(TRACE)).toEqual({
      p_address: "some@one.test",
      p_on: false,
      p_kinds: ["unusual"],
      p_expected: seen,
      p_trace_id: TRACE,
    });
    expect(call.logIds).toEqual({});
    expect(issues("save_alert_recipient", { ...input, address: "no address" })[0]?.path).toBe(
      "input.address",
    );
    expect(issues("save_alert_recipient", { ...input, kinds: [] })).toHaveLength(1);
    expect(issues("save_alert_recipient", { ...input, kinds: ["test"] })).toHaveLength(1);
    // Every key is needed: a missing one never means "all kinds" or "new" by accident.
    for (const key of ["on", "kinds", "expected"])
      expect(issues("save_alert_recipient", { ...input, [key]: undefined })).toHaveLength(1);
    expect(ok("remove_alert_recipient", { address: "a@b.test", expected: seen }).logIds).toEqual(
      {},
    );
    expect(issues("remove_alert_recipient", { address: "a@b.test", expected: null })).toHaveLength(
      1,
    );
  });

  it("a kind and the pause say what the screen showed", () => {
    expect(issues("set_alert_kind", { kind: "unusual", on: false })).toHaveLength(1);
    expect(issues("set_alert_kind", { kind: "x", on: false, expected_on: true })).toHaveLength(1);
    const pause = { paused: true, until: "soon", expected_paused: false, expected_until: null };
    expect(issues("pause_alert_emails", pause)[0]?.path).toBe("input.until");
  });
});

describe("N-Gen's sign-ins", () => {
  it("names a question by the time the read gave, to the microsecond, its reason and country", () => {
    const call = ok("mark_ngen_sign_in_fine", { at: SEEN, flag: "no_access", country: null });
    expect(call.args(TRACE)).toMatchObject({ p_at: SEEN, p_flag: "no_access", p_country: null });
    expect(call.logIds).toEqual({ flag: "no_access" });
    for (const wrong of [
      { at: "today" },
      { flag: "odd" },
      { country: "qx" },
      { country: undefined },
    ])
      expect(
        issues("mark_ngen_sign_in_fine", { at: SEEN, flag: "country", country: "QX", ...wrong }),
      ).toHaveLength(1);
  });

  it("signs out by the question's time and country, and logs neither", () => {
    const call = ok("sign_out_ngen_person", { at: SEEN, country: "QX" });
    expect(call.args(TRACE)).toEqual({ p_at: SEEN, p_country: "QX", p_trace_id: TRACE });
    expect(call.logIds).toEqual({});
    for (const wrong of [{ at: "today" }, { country: null }, { email: "x@y.test" }])
      expect(issues("sign_out_ngen_person", { at: SEEN, country: "QX", ...wrong })).toHaveLength(1);
  });

  it("a client's countries need the ones on the screen, and may be none", () => {
    const input = { organisation_id: ORG, countries: [], expected: ["QX"] };
    expect(ok("set_ngen_countries", input).args(TRACE)).toMatchObject({ p_countries: [] });
    expect(issues("set_ngen_countries", { ...input, expected: undefined })).toHaveLength(1);
    expect(issues("set_ngen_countries", { ...input, countries: ["Qx"] })).toHaveLength(1);
    expect(
      issues("set_ngen_countries", { ...input, countries: Array(31).fill("QX") }),
    ).toHaveLength(1);
  });
});

describe("costs and exchange rates", () => {
  const cost = {
    id: 7,
    month: "2026-12-01",
    category: "salaries",
    amount: 1234.56,
    currency: "EGP",
    organisation_id: null,
    note: " Rent ",
    recurring: true,
    expected_updated_at: SEEN,
  };
  it("a cost needs every key, a whole month and at most two decimals", () => {
    const call = ok("save_cost", cost);
    expect(call.args(TRACE)).toMatchObject({ p_amount: 1234.56, p_note: "Rent" });
    expect(call.logIds).toEqual({ id: "7", month: "2026-12-01" });
    for (const key of Object.keys(cost))
      expect(issues("save_cost", { ...cost, [key]: undefined }).length, key).toBeGreaterThan(0);
    for (const wrong of [
      { month: "2026-12-02" },
      { amount: 1.005 },
      { amount: -1 },
      { amount: "5" },
      { amount: Number.NaN },
      { category: "aws" },
      { currency: "EUR" },
    ])
      expect(issues("save_cost", { ...cost, ...wrong }).length).toBeGreaterThan(0);
    for (const amount of [0, 0.1, 1.1, 19.99, 999_999_999_999.99])
      expect(ok("save_cost", { ...cost, amount }).args(TRACE)).toMatchObject({ p_amount: amount });
  });

  it("a rate needs the one on the screen, and never logs a figure", () => {
    const rate = {
      month: "2026-12-01",
      usd_to_egp: 50.123456,
      note: null,
      expected_usd_to_egp: 50,
    };
    expect(ok("set_fx_rate", rate).logIds).toEqual({ month: "2026-12-01" });
    for (const wrong of [
      { usd_to_egp: 0 },
      { usd_to_egp: 10_001 },
      { usd_to_egp: 1.0000001 },
      { expected_usd_to_egp: undefined },
    ])
      expect(issues("set_fx_rate", { ...rate, ...wrong })).toHaveLength(1);
    expect(issues("remove_cost", { id: 7 })).toHaveLength(1);
  });
});

describe("invoices and payments", () => {
  const line = {
    id: null,
    description: " Setup ",
    description_ar: null,
    kind: "other",
    quantity: 1.5,
    unit_price: -10.01,
  };
  const invoice = {
    id: ID,
    organisation_id: ORG,
    currency: "USD",
    issue_date: "2026-12-01",
    due_date: "2026-12-15",
    period_from: null,
    period_to: null,
    tax_rate: 0.14,
    notes: null,
    lines: [line],
    expected_updated_at: SEEN,
  };
  it("a draft needs every key, and a line can't say what it bills", () => {
    const call = ok("save_invoice", invoice);
    expect(call.args(TRACE)).toMatchObject({ p_lines: [{ ...line, description: "Setup" }] });
    expect(call.logIds).toEqual({ id: ID, lines: "1" });
    for (const key of Object.keys(invoice))
      expect(issues("save_invoice", { ...invoice, [key]: undefined }).length, key).toBe(1);
    for (const wrong of [
      { tax_rate: 14 },
      { tax_rate: 0.12345 },
      { currency: "EUR" },
      { lines: [] },
      { lines: Array(61).fill(line) },
      ...[
        { ref: "item:1" },
        { quantity: 0 },
        { quantity: 1.0001 },
        { unit_price: 1.005 },
        { unit_price: "5" },
        { kind: "odd" },
        { description: " " },
      ].map((odd) => ({ lines: [{ ...line, ...odd }] })),
    ])
      expect(
        issues("save_invoice", { ...invoice, ...wrong }).length,
        JSON.stringify(wrong),
      ).toBeGreaterThan(0);
  });

  it("sending needs the number and the address, and logs neither", () => {
    const send = {
      id: ID,
      typed_number: " NM-2026-0001 ",
      send_to: "x@y.test",
      expected_updated_at: SEEN,
    };
    const call = ok("send_invoice", send);
    expect(call.args(TRACE)).toMatchObject({ p_typed_number: "NM-2026-0001" });
    expect(call.logIds).toEqual({ id: ID });
    for (const wrong of [{ typed_number: null }, { typed_number: "1" }, { send_to: "" }])
      expect(issues("send_invoice", { ...send, ...wrong })).toHaveLength(1);
    expect(issues("settle_invoice_send", { send_id: ID })).toHaveLength(1);
  });

  it("a void needs its reason, and a payment what arrived; no amount or word is logged", () => {
    const gone = { id: ID, typed_number: null, reason: "Wrong", expected_updated_at: SEEN };
    expect(ok("void_invoice", gone).logIds).toEqual({ id: ID });
    expect(issues("void_invoice", { ...gone, reason: " " })).toHaveLength(1);
    expect(issues("void_payment", { id: 7, reason: "", expected_updated_at: SEEN })).toHaveLength(
      1,
    );
    const paid = {
      invoice_id: ID,
      amount: 10.5,
      paid_on: "2026-12-02",
      method: "cash",
      reference: "R1",
      note: null,
      expected_updated_at: SEEN,
    };
    expect(ok("record_payment", paid).logIds).toEqual({ invoice: ID });
    for (const wrong of [{ amount: 0 }, { amount: 1.005 }, { method: "odd" }, { paid_on: "x" }])
      expect(issues("record_payment", { ...paid, ...wrong })).toHaveLength(1);
  });
});

describe("a client's monthly report", () => {
  const report = { organisation_id: ORG, month: "2027-01-01", expected_updated_at: null };
  const send = {
    ...report,
    send_to: "x@y.test",
    subject: "January",
    lines: ["One.", "Two."],
    figures_mark: "0123456789abcdef0123456789abcdef",
  };

  it("takes a note or none, for a whole month, and never logs its words", () => {
    const save = { ...report, note: "A note", lang: "en" };
    expect(ok("save_client_report", save).logIds).toEqual({
      organisation: ORG,
      month: "2027-01-01",
    });
    expect(ok("save_client_report", { ...save, note: null }).args(TRACE)).toMatchObject({
      p_note: null,
      p_expected_updated_at: null,
    });
    for (const wrong of [{ month: "2027-01-02" }, { lang: "fr" }, { note: "x".repeat(601) }])
      expect(issues("save_client_report", { ...save, ...wrong })).toHaveLength(1);
  });

  it("is sent with the email's words and the figures looked at, and logs no address", () => {
    expect(JSON.stringify(ok("send_client_report", send).logIds)).not.toMatch(/@|January/);
    for (const wrong of [
      { send_to: "" },
      { subject: " " },
      { lines: [] },
      { lines: ["1", "2", "3", "4", "5", "6", "7"] },
      { figures_mark: "x" },
    ])
      expect(issues("send_client_report", { ...send, ...wrong })).toHaveLength(1);
    expect(issues("settle_report_send", { send_id: ID })).toHaveLength(1);
  });
});

describe("publishing a brochure", () => {
  const page = { brand: "b", market: "AE", model: "car-1", expected_updated_at: null };
  const ask = {
    ...page,
    action: "publish",
    fingerprint: "0123456789abcdef0123456789abcdef",
    version: null,
    agreed_by: "A Person",
    agreed_on: "2026-12-30",
    agreement_kept_at: "a folder",
  };

  it("names the brochure by its ids, and never logs who agreed", () => {
    expect(ok("request_brochure_publish", ask).logIds).toEqual({
      brochure: "b/car-1/AE",
      action: "publish",
    });
    for (const wrong of [
      { brand: "B" },
      { market: "ae" },
      { model: "../x" },
      { action: "offline" },
      { fingerprint: "x" },
      { version: 1.5 },
      { agreed_on: "yesterday" },
      { agreed_by: "x".repeat(121) },
    ])
      expect(issues("request_brochure_publish", { ...ask, ...wrong })).toHaveLength(1);
  });

  it("takes one down by what the person chose", () => {
    const down = { ...page, offline: false, page_brand: null };
    expect(ok("take_down_brochure", down).args(TRACE)).toMatchObject({
      p_offline: false,
      p_page_brand: null,
    });
    expect(issues("take_down_brochure", { ...down, offline: null })).toHaveLength(1);
  });
});

describe("the bell's notifications", () => {
  it("are marked by their keys, 1 to 50 of them, and only how many is logged", () => {
    expect(ok("mark_notifications_read", { keys: ["lead_new:older-7"] }).logIds).toEqual({
      notifications: "1",
    });
    const many = Array.from({ length: NOTIFICATIONS_MARK_MAX + 1 }, (_, i) => `x:${i}`);
    for (const keys of [[], many, ["no key"], "all"])
      expect(issues("mark_notifications_read", { keys })).toHaveLength(1);
  });
});

describe("a car's prices and its Arabic name", () => {
  it("needs every key, so a missing one never changes what a price says", () => {
    for (const key of Object.keys(PRICE)) {
      const rest = Object.fromEntries(Object.entries(PRICE).filter(([name]) => name !== key));
      expect(issues("set_trim_price", rest)[0]?.path, key).toBe(`input.${key}`);
    }
    expect(issues("remove_trim_price", { trim_id: ID, market: "QX" })[0]?.path).toBe(
      "input.expected_updated_at",
    );
  });

  it("refuses what isn't a price, a day or a website's link", () => {
    for (const amount of [0, -1, 1.005, 10_000_000_000, "1000", NaN])
      expect(issues("set_trim_price", { ...PRICE, amount })[0]?.path).toBe("input.amount");
    for (const source_url of [
      "http://a.example.com",
      "https://a.example.com@b.example.com/",
      "https://127.0.0.1/",
      "https://localhost/",
      "javascript:alert(1)",
      'https://a.example.com/"><b>',
      "",
    ])
      expect(issues("set_trim_price", { ...PRICE, source_url })[0]?.path).toBe("input.source_url");
    expect(issues("set_trim_price", { ...PRICE, seen_on: "31/12/2026" })[0]?.path).toBe(
      "input.seen_on",
    );
    expect(issues("set_trim_price", { ...PRICE, set_by: ID })[0]?.path).toBe("input");
  });

  it("takes an Arabic name or none, and never the English one again", () => {
    const name = { model_id: ID, expected_name_ar: "Car" };
    expect(ok("set_car_arabic_name", { ...name, name_ar: " سيارة 4 " }).args(TRACE)).toMatchObject({
      p_name_ar: "سيارة 4",
    });
    expect(ok("set_car_arabic_name", { ...name, name_ar: null }).args(TRACE)).toMatchObject({
      p_name_ar: null,
    });
    for (const name_ar of ["Car", "", "سيارة\nسيارة", "س".repeat(CAR_NAME_MAX + 1)])
      expect(issues("set_car_arabic_name", { ...name, name_ar })[0]?.path).toBe("input.name_ar");
  });

  it("logs which trim and market, and never the price, its link or a name", () => {
    expect(ok("set_trim_price", PRICE).logIds).toEqual({ trim_id: ID_OF_TRIM, market: "QX" });
    expect(
      ok("set_car_arabic_name", { model_id: ID, name_ar: "سيارة", expected_name_ar: "Car" }).logIds,
    ).toEqual({ id: ID });
  });
});

describe("a car's and a brand's markets", () => {
  it("needs every key, so a missing one never takes a configurator off", () => {
    expect(issues("add_car_market", { model_id: ID, market: "QX" })[0]?.path).toBe(
      "input.configurator_id",
    );
    expect(
      issues("set_car_market_configurator", { model_id: ID, market: "QX", configurator_id: ID }),
    ).toEqual([
      {
        path: "input.expected_configurator_id",
        message: "expected_configurator_id must be a UUID or null",
      },
    ]);
    expect(issues("remove_car_market", { model_id: ID, market: "QX" })).toHaveLength(1);
  });

  it("refuses what isn't a market, a currency or a language", () => {
    for (const market of ["qx", "QXX", "", null])
      expect(issues("add_car_market", { model_id: ID, market, configurator_id: null })).toEqual([
        { path: "input.market", message: "market must be a two-letter code" },
      ]);
    const brand = { brand_id: ORG, market: "QX", currency: "QXD", locale: "en" };
    expect(issues("add_brand_market", { ...brand, currency: "$" })[0]?.path).toBe("input.currency");
    expect(issues("add_brand_market", { ...brand, locale: "English" })[0]?.path).toBe(
      "input.locale",
    );
    expect(issues("add_brand_market", { ...brand, live: true })[0]?.path).toBe("input");
  });

  it("sends the time a brand's market was seen exactly as the read gave it", () => {
    const call = ok("remove_brand_market", {
      brand_id: ORG,
      market: "QX",
      expected_updated_at: SEEN,
    });
    expect(call.args(TRACE)).toMatchObject({ p_expected_updated_at: SEEN });
    expect(call.logIds).toEqual({ brand_id: ORG });
  });
});

describe("the older requests and the alerts", () => {
  it("a status names the one on the screen, in the leads' words", () => {
    const input = { id: 7, status: "scheduled", expected_status: "new" };
    const call = ok("set_legacy_lead_status", input);
    expect(call.args(TRACE)).toEqual({
      p_id: 7,
      p_status: "scheduled",
      p_expected_status: "new",
      p_trace_id: TRACE,
    });
    expect(call.logIds).toEqual({ id: "7", lead_status: "scheduled" });
    expect(issues("set_legacy_lead_status", { id: 7, status: "scheduled" })).toHaveLength(1);
    expect(issues("set_legacy_lead_status", { ...input, status: "booked" })[0]?.path).toBe(
      "input.status",
    );
  });

  it("a reveal and a note take one request, and a note's words are never logged", () => {
    for (const id of ["7", 0, 1.5, null])
      expect(issues("reveal_legacy_lead_contact", { id, field: "phone" })[0]?.path).toBe(
        "input.id",
      );
    expect(issues("reveal_legacy_lead_contact", { id: 7, field: "name" })).toHaveLength(1);
    const note = ok("add_legacy_lead_note", { id: 7, note: "  Rang twice " });
    expect(note.args(TRACE)).toMatchObject({ p_note: "Rang twice" });
    expect(note.logIds).toEqual({ id: "7" });
    expect(issues("add_legacy_lead_note", { id: 7, note: " " })).toHaveLength(1);
  });

  it("alerts are named, 1 to 50 of them, and only how many is logged", () => {
    expect(ok("mark_alerts_read", { ids: [3, 4] }).logIds).toEqual({ alerts: "2" });
    const many = Array.from({ length: LEAD_EXPORT_MAX + 1 }, (_, i) => i + 1);
    expect(issues("export_legacy_leads", { ids: many })).toHaveLength(1);
    expect(ok("export_legacy_leads", { ids: [7, 8] }).logIds).toEqual({ leads: "2" });
    for (const ids of [[], Array.from({ length: ALERTS_MARK_MAX + 1 }, (_, i) => i + 1), "all"])
      expect(issues("mark_alerts_read", { ids })).toHaveLength(1);
    expect(issues("mark_alerts_read", {})).toHaveLength(1);
  });
});

describe("set_brand_link_market", () => {
  const input = { organisation_id: ORG, brand_id: "demo-brand", market: "eg" };

  it("maps to its RPC in the clients area", () => {
    const call = ok("set_brand_link_market", input);
    expect(call.rpc).toBe("admin_set_brand_link_market");
    expect(call.area).toBe("clients");
    expect(call.args(TRACE)).toEqual({
      p_organisation_id: ORG,
      p_brand_id: "demo-brand",
      p_market: "eg",
      p_trace_id: TRACE,
    });
    // The market value is not an id: it stays out of the logs.
    expect(call.logIds).toEqual({ organisation_id: ORG, brand_id: "demo-brand" });
  });

  it("clears the market only with an explicit null", () => {
    expect(ok("set_brand_link_market", { ...input, market: null }).args(TRACE)).toMatchObject({
      p_market: null,
    });
    expect(issues("set_brand_link_market", { organisation_id: ORG, brand_id: "x" })[0]?.path).toBe(
      "input.market",
    );
  });

  it.each([
    ["GLOBAL", "market must be 2 to 12 lowercase letters (a-z)"],
    ["a", "market must be 2 to 12 lowercase letters (a-z)"],
    ["eg-1", "market must be 2 to 12 lowercase letters (a-z)"],
    ["abcdefghijklm", "market must be 2 to 12 lowercase letters (a-z)"],
    ["internal", "market must not be internal, company or global"],
    ["company", "market must not be internal, company or global"],
    ["global", "market must not be internal, company or global"],
  ])("refuses the market %s as the database would", (market, message) => {
    expect(issues("set_brand_link_market", { ...input, market })).toEqual([
      { path: "input.market", message },
    ]);
  });

  it("checks brand_id's length and organisation_id's shape", () => {
    expect(issues("set_brand_link_market", { ...input, brand_id: "" })[0]?.path).toBe(
      "input.brand_id",
    );
    expect(issues("set_brand_link_market", { ...input, brand_id: "x".repeat(201) })[0]?.path).toBe(
      "input.brand_id",
    );
    expect(ok("set_brand_link_market", { ...input, brand_id: "x".repeat(200) }).rpc).toBe(
      "admin_set_brand_link_market",
    );
    expect(issues("set_brand_link_market", { ...input, organisation_id: 7 })[0]?.path).toBe(
      "input.organisation_id",
    );
  });
});

describe("recycle_bin", () => {
  it("is a read, by entity, with no trace id argument", () => {
    const call = ok("recycle_bin", { entity: "brand" });
    expect(call.access).toBe("r");
    expect(call.area).toBe("clients");
    expect(call.args(TRACE)).toEqual({ p_entity: "brand" });
    expect(issues("recycle_bin", { entity: "lead" })[0]?.path).toBe("input.entity");
  });
});

describe("the lead actions", () => {
  const none = { market: null, type: null, status: null, from: null, to: null };

  it("reveal takes one lead and one field", () => {
    expect(ok("reveal_lead_contact", { id: ID, field: "email" }).args(TRACE)).toEqual({
      p_id: ID,
      p_field: "email",
      p_trace_id: TRACE,
    });
    expect(issues("reveal_lead_contact", { id: ID, field: "full_name" })).toEqual([
      { path: "input.field", message: "field must be phone or email" },
    ]);
    expect(issues("reveal_lead_contact", { id: [ID], field: "phone" })[0]?.path).toBe("input.id");
  });

  it("an export names every filter, so a missing one never widens it", () => {
    const input = { ...none, market: "QX", type: "quote", from: "2026-01-01", to: "2026-01-31" };
    expect(ok("export_leads", input).args(TRACE)).toEqual({
      p_market: "QX",
      p_type: "quote",
      p_status: null,
      p_from: "2026-01-01",
      p_to: "2026-01-31",
      p_trace_id: TRACE,
    });
    expect(issues("export_leads", {}).length).toBe(5);
    for (const bad of [{ market: "qx" }, { type: "trade_in" }, { status: "x" }, { from: "1 Jan" }])
      expect(issues("export_leads", { ...none, ...bad })[0]?.path).toBe(
        `input.${Object.keys(bad)[0]}`,
      );
  });

  it("status is a closed list, and is logged beside the HTTP status, not over it", () => {
    const call = ok("set_lead_status", { id: ID, status: "won" });
    expect(call.logIds).toEqual({ id: ID, lead_status: "won" });
    expect(issues("set_lead_status", { id: ID, status: "nurture" })[0]?.path).toBe("input.status");
  });

  it("a note is trimmed, bounded as the database bounds it, and never logged", () => {
    const call = ok("add_lead_note", { id: ID, note: "  Call back \n" });
    expect(call.args(TRACE)).toEqual({ p_id: ID, p_note: "Call back", p_trace_id: TRACE });
    expect(call.logIds).toEqual({ id: ID });
    expect([LEAD_NOTE_MAX_LENGTH, LEAD_EXPORT_MAX]).toEqual([DB_NOTE_MAX, DB_EXPORT_MAX]);
    expect(issues("add_lead_note", { id: ID, note: " " })[0]?.path).toBe("input.note");
    expect(issues("add_lead_note", { id: ID, note: "x".repeat(2001) })[0]?.path).toBe("input.note");
  });
});

describe("the links we hand out", () => {
  const link = {
    id: null,
    group: "send",
    name: " A link ",
    purpose: "What for",
    audience: "Any client",
    languages: ["en"],
    url: "https://studio.example/a",
    access: "open",
    offline: false,
    roles: null,
    counted_as: "pitch intro",
    after: "first",
    expected_updated_at: null,
  };
  const path = (more: object) => issues("save_staff_link", { ...link, ...more })[0]?.path;

  it("a save names every field, and its words and address are never logged", () => {
    const call = ok("save_staff_link", { ...link, id: ID, expected_updated_at: SEEN });
    expect(call.args(TRACE)).toMatchObject({ p_name: "A link", p_expected_updated_at: SEEN });
    expect(call.logIds).toEqual({ id: ID });
    expect(ok("save_staff_link", link).logIds).toEqual({});
    for (const key of Object.keys(link))
      expect(path({ [key]: undefined }), key).toBe(`input.${key}`);
  });

  it("an address is a website's, over https, as the database has it", () => {
    for (const url of [
      "http://a.example",
      "javascript:alert(1)",
      "https://localhost/x",
      "https://127.0.0.1/",
      "https://[::1]/",
      "https://user:pass@a.example",
      "https://a.example:8443/",
      "https://a.example/a b",
      "https://a.example\\@b.example",
    ])
      expect(path({ url }), url).toBe("input.url");
  });

  it("a check says which address was asked", () => {
    const results = [{ id: ID, url: "https://a.example", ok: true }];
    expect(ok("staff_links_checked", { results }).logIds).toEqual({ links: "1" });
    expect(issues("staff_links_checked", { results: [] })[0]?.path).toBe("input.results");
    expect(issues("staff_links_checked", { results: [{ id: ID, ok: true }] })[0]?.path).toBe(
      "input.results.0.url",
    );
  });

  it("has the database's limits", () => {
    expect([LINK_LENGTHS, LINK_CHECKS_MAX]).toEqual([DB_LINK_LENGTHS, DB_LINK_CHECKS]);
  });
});

const SETTINGS = {
  ui: { showPrice: false, fonts: { ui: { family: "Fixture Sans" } } },
  defaults: { frameIndex: 12 },
  lightings: [{ id: "Outdoor", label: "Outdoor" }],
  defaults_lighting: "Outdoor",
  dayNight: null,
  interactionBase: {},
  interactions: [],
};

describe("a car's settings", () => {
  const save = {
    brand_key: "fx",
    model_key: "one",
    expected_version: 3,
    based_on: "print-0001",
    sections: SETTINGS,
    live_sections: null,
  };
  const path = (more: object) => issues("save_car_settings", { ...save, ...more })[0]?.path;

  it("names all seven sections and no other, and logs none of them", () => {
    const call = ok("save_car_settings", save);
    expect(call.args(TRACE)).toMatchObject({ p_sections: SETTINGS, p_live_sections: null });
    expect(call.logIds).toEqual({ expected_version: "3" });
    for (const key of Object.keys(SETTINGS))
      expect(path({ sections: { ...SETTINGS, [key]: undefined } }), key).toBe(
        `input.sections.${key}`,
      );
    expect(path({ sections: { ...SETTINGS, colors: [] } })).toBe("input.sections");
    expect(path({ sections: { ...SETTINGS, interactions: {} } })).toBe(
      "input.sections.interactions",
    );
    expect(path({ sections: { ...SETTINGS, ui: { x: "x".repeat(CAR_SETTINGS_MAX_BYTES) } } })).toBe(
      "input.sections",
    );
    expect(path({ live_sections: undefined })).toBe("input.live_sections");
    expect(path({ based_on: "a b" })).toBe("input.based_on");
    expect(path({ brand_key: "../x" })).toBe("input.brand_key");
  });
});

describe("a staff member's name", () => {
  it("is one line of 1 to 120 characters, and is never logged", () => {
    const own = (name: unknown) => ({ name, expected_name: null });
    expect(ok("set_own_name", own("  Zoë O'Neil ")).args(TRACE)).toMatchObject({
      p_name: "Zoë O'Neil",
      p_expected_name: null,
    });
    expect(ok("set_own_name", own("سارة")).logIds).toEqual({});
    expect(ok("set_staff_name", { user_id: ID, name: "A", expected_name: "B" }).logIds).toEqual({
      user_id: ID,
    });
    for (const bad of ["", "  ", "x".repeat(STAFF_NAME_MAX + 1), "two\nlines", null, 5])
      expect(issues("set_own_name", own(bad))[0]?.path).toBe("input.name");
    expect(issues("set_own_name", { name: "A" })[0]?.path).toBe("input.expected_name");
    expect(STAFF_NAME_MAX).toBe(DB_NAME_MAX);
  });
});

// The contract with the database: each RPC exists in the migrations with exactly the parameters the
// registry sends (DatabaseFunctions is hand-written, so this ties it to the SQL), is granted to
// authenticated, and checks the area the registry logs.
describe("contract with the migrations", () => {
  const dir = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));
  const sql = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(dir + f, "utf8"))
    .join("\n");

  /** The parameter names of the last definition of public.<name>. */
  function params(name: string): string[] {
    const re = new RegExp(`create or replace function public\\.${name}\\(([^)]*)\\)`, "gi");
    const all = [...sql.matchAll(re)];
    expect(all.length, `public.${name} is defined in a migration`).toBeGreaterThan(0);
    const list = all.at(-1)![1]!;
    return list
      .split(",")
      .map((p) => p.trim().split(/\s+/)[0]!)
      .filter(Boolean);
  }

  const sample: Record<ActionName, unknown> = {
    ...CLIENT_SAMPLES,
    ...CONTRACT_SAMPLES,
    soft_delete: { entity: "brand", id: ID },
    restore: { entity: "brand", id: ID },
    set_brand_link_market: { organisation_id: ORG, brand_id: "b", market: "eg" },
    recycle_bin: { entity: "brand" },
    reveal_lead_contact: { id: ID, field: "phone" },
    export_leads: { market: null, type: null, status: null, from: null, to: null },
    set_lead_status: { id: ID, status: "won" },
    add_lead_note: { id: ID, note: "n" },
    save_staff_link: {
      id: null,
      group: "team",
      name: "A",
      purpose: "B",
      audience: "C",
      languages: [],
      url: "https://a.example",
      access: "open",
      offline: false,
      roles: ["sales"],
      counted_as: null,
      after: null,
      expected_updated_at: null,
    },
    hide_staff_link: { id: ID, hidden: true, expected_updated_at: SEEN },
    request_brochure_publish: {
      brand: "b",
      market: "AE",
      model: "car-1",
      action: "publish",
      fingerprint: "0123456789abcdef0123456789abcdef",
      version: null,
      agreed_by: null,
      agreed_on: null,
      agreement_kept_at: null,
      expected_updated_at: null,
    },
    take_down_brochure: {
      brand: "b",
      market: "AE",
      model: "car-1",
      offline: true,
      page_brand: null,
      expected_updated_at: SEEN,
    },
    staff_links_checked: { results: [{ id: ID, url: "https://a.example", ok: true }] },
    reveal_legacy_lead_contact: { id: 7, field: "phone" },
    set_legacy_lead_status: { id: 7, status: "closed", expected_status: "new" },
    add_legacy_lead_note: { id: 7, note: "n" },
    export_legacy_leads: { ids: [7] },
    mark_alerts_read: { ids: [7] },
    solve_problem: { id: 7 },
    put_away_problems: { ids: [7] },
    bring_back_problems: { ids: [7] },
    save_alert_recipient: { address: "x@y.test", on: true, kinds: null, expected: null },
    remove_alert_recipient: { address: "x@y.test", expected: { on: true, kinds: null } },
    set_alert_kind: { kind: "unusual", on: false, expected_on: true },
    pause_alert_emails: {
      paused: true,
      until: "2026-12-31",
      expected_paused: false,
      expected_until: null,
    },
    mark_ngen_sign_in_fine: { at: SEEN, flag: "country", country: "QX" },
    set_ngen_countries: { organisation_id: ORG, countries: ["QX"], expected: [] },
    sign_out_ngen_person: { at: SEEN, country: "QX" },
    save_cost: {
      id: null,
      month: "2026-12-01",
      category: "other",
      amount: 12.34,
      currency: "USD",
      organisation_id: null,
      note: null,
      recurring: false,
      expected_updated_at: null,
    },
    remove_cost: { id: 7, expected_updated_at: SEEN },
    set_fx_rate: { month: "2026-12-01", usd_to_egp: 50.5, note: null, expected_usd_to_egp: null },
    save_invoice: {
      id: null,
      organisation_id: ORG,
      currency: "USD",
      issue_date: "2026-12-01",
      due_date: "2026-12-15",
      period_from: null,
      period_to: null,
      tax_rate: 0,
      notes: null,
      lines: [
        {
          id: null,
          description: "a",
          description_ar: null,
          kind: "other",
          quantity: 1,
          unit_price: 5,
        },
      ],
      expected_updated_at: null,
    },
    void_invoice: { id: ID, typed_number: null, reason: "r", expected_updated_at: SEEN },
    record_payment: {
      invoice_id: ID,
      amount: 5,
      paid_on: "2026-12-02",
      method: "cash",
      reference: null,
      note: null,
      expected_updated_at: SEEN,
    },
    void_payment: { id: 7, reason: "r", expected_updated_at: SEEN },
    send_invoice: {
      id: ID,
      typed_number: "NM-2026-0001",
      send_to: "x@y.test",
      expected_updated_at: SEEN,
    },
    settle_invoice_send: { send_id: ID, arrived: false },
    save_client_report: {
      organisation_id: ORG,
      month: "2027-01-01",
      note: null,
      lang: "en",
      expected_updated_at: SEEN,
    },
    send_client_report: {
      organisation_id: ORG,
      month: "2027-01-01",
      send_to: "x@y.test",
      subject: "January",
      lines: ["One."],
      figures_mark: "0123456789abcdef0123456789abcdef",
      expected_updated_at: SEEN,
    },
    settle_report_send: { send_id: ID, arrived: true },
    ask_money_run: {},
    set_own_name: { name: "A Person", expected_name: null },
    set_staff_name: { user_id: ID, name: "A Person", expected_name: null },
    mark_notifications_read: { keys: ["lead_new:older-7"] },
    save_car_settings: {
      brand_key: "fx",
      model_key: "one",
      expected_version: 0,
      based_on: "print-0001",
      sections: SETTINGS,
      live_sections: SETTINGS,
    },
    mark_car_settings_live: {
      brand_key: "fx",
      model_key: "one",
      version: 2,
      fingerprint: "print-0002",
    },
    add_car_market: { model_id: ID, market: "QX", configurator_id: null },
    set_car_market_configurator: {
      model_id: ID,
      market: "QX",
      expected_configurator_id: null,
      configurator_id: ORG,
    },
    remove_car_market: { model_id: ID, market: "QX", expected_configurator_id: ORG },
    add_brand_market: { brand_id: ORG, market: "QX", currency: "QXD", locale: "ar-QX" },
    remove_brand_market: { brand_id: ORG, market: "QX", expected_updated_at: SEEN },
    set_trim_price: PRICE,
    remove_trim_price: { trim_id: ID_OF_TRIM, market: "QX", expected_updated_at: SEEN },
    set_car_arabic_name: { model_id: ID, name_ar: "سيارة", expected_name_ar: "Car" },
  };

  it.each(ACTION_NAMES)("%s sends exactly its RPC's parameters", (action) => {
    const call = ok(action, sample[action]);
    expect(Object.keys(call.args(TRACE)).sort()).toEqual(params(call.rpc).sort());
    expect(sql).toMatch(
      new RegExp(
        `grant\\s+execute on function public\\.${call.rpc}\\([^)]*\\)\\s+to authenticated`,
      ),
    );
  });

  it("uses the areas the database uses", () => {
    expect(sql).toContain(
      "select case p_entity when 'brand' then 'clients' when 'model' then 'catalogue' end",
    );
    // A reveal is for whoever reads leads (owner, 2026-12-30); it is still counted as a write.
    for (const [rpc, needs] of [
      ["reveal_lead_contact", "r"],
      ["export_leads", "w"],
      ["set_lead_status", "w"],
      ["add_lead_note", "w"],
    ] as const) {
      const body = sql
        .split(`create or replace function public.${ACTIONS[rpc].rpc}(`)
        .at(-1)
        ?.split("$fn$;")[0];
      expect(body, rpc).toContain(`app_auth.require_staff('leads', '${needs}')`);
      expect(body, rpc).toContain("app_auth.take_staff_write()");
      expect(ok(rpc, sample[rpc])).toMatchObject({ area: "leads", access: "w" });
    }
    for (const [action, area, needs] of [
      ["add_client", "clients", "w"],
      ["update_client", "clients", "w"],
      ["archive_client", "clients", "w"],
      ["bring_back_client", "clients", "w"],
      ["add_client_brand", "clients", "w"],
      ["change_client_brand_market", "clients", "w"],
      ["take_off_client_brand", "clients", "w"],
      ["set_brand_contact", "clients", "w"],
      ["set_client_person_role", "clients", "w"],
      ["remove_client_person", "clients", "w"],
      ["reveal_legacy_lead_contact", "leads", "r"],
      ["set_legacy_lead_status", "leads", "w"],
      ["add_legacy_lead_note", "leads", "w"],
      ["export_legacy_leads", "leads", "w"],
      ["mark_alerts_read", "system", "w"],
      ["solve_problem", "overview", "w"],
      ["put_away_problems", "overview", "w"],
      ["bring_back_problems", "overview", "w"],
      ["save_alert_recipient", "system", "w"],
      ["remove_alert_recipient", "system", "w"],
      ["set_alert_kind", "system", "w"],
      ["pause_alert_emails", "system", "w"],
      ["mark_ngen_sign_in_fine", "system", "w"],
      ["set_ngen_countries", "system", "w"],
      ["sign_out_ngen_person", "system", "w"],
      ["save_cost", "finance", "w"],
      ["remove_cost", "finance", "w"],
      ["set_fx_rate", "finance", "w"],
      ["save_contract", "clients", "w"],
      ["end_contract", "clients", "w"],
      ["save_charge", "clients", "w"],
      ["remove_charge", "clients", "w"],
      ["save_exception", "prices", "w"],
      ["end_exception", "prices", "w"],
      ["add_topup", "prices", "w"],
      ["correct_topup", "prices", "w"],
      ["save_invoice", "finance", "w"],
      ["void_invoice", "finance", "w"],
      ["record_payment", "finance", "w"],
      ["void_payment", "finance", "w"],
      ["send_invoice", "finance", "w"],
      ["settle_invoice_send", "finance", "w"],
      ["ask_money_run", "finance", "w"],
      ["save_client_report", "clients", "w"],
      ["send_client_report", "clients", "w"],
      ["settle_report_send", "clients", "w"],
      ["mark_notifications_read", "overview", "r"],
      ["set_own_name", "overview", "r"],
      ["set_staff_name", "staff", "w"],
      ["save_car_settings", "catalogue", "w"],
      ["mark_car_settings_live", "catalogue", "w"],
    ] as const) {
      const body = sql.split(`function public.${ACTIONS[action].rpc}(`)[1]?.split("$fn$;")[0];
      expect(body, action).toContain(`app_auth.require_staff('${area}', '${needs}')`);
      expect(body, action).toContain("app_auth.take_staff_write()");
      expect(ok(action, sample[action])).toMatchObject({ area, access: "w" });
    }
    for (const action of MARKET_ACTIONS) {
      const body = sql.split(`function public.${ACTIONS[action].rpc}(`)[1]?.split("$fn$;")[0];
      expect(body, action).toContain("app_auth.require_staff('catalogue', 'w')");
      expect(ok(action, sample[action])).toMatchObject({ area: "catalogue", access: "w" });
    }
    for (const [action, area, needs] of [
      ["save_staff_link", "brochures", "w"],
      ["hide_staff_link", "brochures", "w"],
      ["staff_links_checked", "overview", "r"],
    ] as const) {
      const body = sql.split(`function public.${ACTIONS[action].rpc}(`)[1]?.split("$fn$;")[0];
      expect(body, action).toContain(`app_auth.require_staff('${area}', '${needs}')`);
      expect(body, action).toContain("app_auth.take_staff_write()");
      expect(ok(action, sample[action])).toMatchObject({ area, access: "w" });
    }
    for (const action of ["request_brochure_publish", "take_down_brochure"] as const) {
      const body = sql.split(`function public.${ACTIONS[action].rpc}(`)[1]?.split("$fn$;")[0];
      expect(body, action).toContain("app_auth.require_brochure_publisher()");
      expect(body, action).toContain("app_auth.take_staff_write()");
      expect(ok(action, sample[action])).toMatchObject({ area: "brochures", access: "w" });
    }
    expect(SOFT_DELETE_AREA).toEqual({ brand: "clients", model: "catalogue" });
    expect(sql).toMatch(
      /function public\.admin_set_brand_link_market[\s\S]*?app_auth\.require_staff\('clients', 'w'\)/,
    );
  });

  it("lets the owner and operations set a price, and takes a name as long as the database does", () => {
    for (const action of ["set_trim_price", "remove_trim_price"] as const) {
      const body = sql.split(`function public.${ACTIONS[action].rpc}(`)[1]?.split("$fn$;")[0];
      expect(body, action).toContain("app_auth.require_price_setter()");
      expect(ok(action, sample[action])).toMatchObject({ area: "catalogue", access: "w" });
    }
    expect(sql).toMatch(
      /function app_auth\.require_price_setter\(\)[\s\S]*?app_auth\.require_staff\('catalogue', 'w'\)/,
    );
    expect(sql).toMatch(
      new RegExp(`function app_auth\\.person_name\\([\\s\\S]*?between 1 and ${CAR_NAME_MAX}\\b`),
    );
  });

  it("knows the database's alert kinds", () => {
    const at = sql.lastIndexOf("create or replace function app_auth.alert_kinds()");
    const kinds = [...sql.slice(at, sql.indexOf("$fn$;", at)).matchAll(/'(\w+)'/g)].map(
      (m) => m[1],
    );
    expect(kinds).toEqual([...ALERT_KINDS]);
  });

  it("has one entry per RPC, and nothing else", () => {
    expect(
      Object.values(ACTIONS)
        .map((a) => a.rpc)
        .sort(),
    ).toEqual([
      "admin_add_brand_market",
      "admin_add_car_market",
      "admin_add_client",
      "admin_add_client_brand",
      "admin_add_lead_note",
      "admin_add_legacy_lead_note",
      "admin_add_topup",
      "admin_archive_client",
      "admin_ask_money_run",
      "admin_bring_back_client",
      "admin_bring_back_problems",
      "admin_change_client_brand_market",
      "admin_correct_topup",
      "admin_end_contract",
      "admin_end_exception",
      "admin_export_leads",
      "admin_export_legacy_leads",
      "admin_hide_staff_link",
      "admin_mark_alerts_read",
      "admin_mark_car_settings_live",
      "admin_mark_ngen_sign_in_fine",
      "admin_mark_notifications_read",
      "admin_pause_alert_emails",
      "admin_put_away_problems",
      "admin_record_payment",
      "admin_recycle_bin",
      "admin_remove_alert_recipient",
      "admin_remove_brand_market",
      "admin_remove_car_market",
      "admin_remove_charge",
      "admin_remove_client_person",
      "admin_remove_cost",
      "admin_remove_trim_price",
      "admin_request_brochure_publish",
      "admin_restore",
      "admin_reveal_lead_contact",
      "admin_reveal_legacy_lead_contact",
      "admin_save_alert_recipient",
      "admin_save_car_settings",
      "admin_save_charge",
      "admin_save_client_report",
      "admin_save_contract",
      "admin_save_cost",
      "admin_save_exception",
      "admin_save_invoice",
      "admin_save_staff_link",
      "admin_send_client_report",
      "admin_send_invoice",
      "admin_set_alert_kind",
      "admin_set_brand_contact",
      "admin_set_brand_link_market",
      "admin_set_car_arabic_name",
      "admin_set_car_market_configurator",
      "admin_set_client_person_role",
      "admin_set_fx_rate",
      "admin_set_lead_status",
      "admin_set_legacy_lead_status",
      "admin_set_ngen_countries",
      "admin_set_own_name",
      "admin_set_staff_name",
      "admin_set_trim_price",
      "admin_settle_invoice_send",
      "admin_settle_report_send",
      "admin_sign_out_ngen_person",
      "admin_soft_delete",
      "admin_solve_problem",
      "admin_staff_links_checked",
      "admin_take_down_brochure",
      "admin_take_off_client_brand",
      "admin_update_client",
      "admin_void_invoice",
      "admin_void_payment",
    ]);
  });
});
