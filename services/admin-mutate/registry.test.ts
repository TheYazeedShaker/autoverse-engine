import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  LEAD_NOTE_MAX_LENGTH as DB_NOTE_MAX,
  LINK_CHECKS_MAX as DB_LINK_CHECKS,
  LINK_LENGTHS as DB_LINK_LENGTHS,
} from "../../packages/engine-core/src/database.types.ts";
import {
  ACTIONS,
  ACTION_NAMES,
  LEAD_NOTE_MAX_LENGTH,
  LINK_CHECKS_MAX,
  LINK_LENGTHS,
  prepare,
  SOFT_DELETE_AREA,
  type ActionName,
} from "./registry.ts";

const ID = "11111111-2222-3333-4444-555555555555";
const ORG = "66666666-7777-8888-9999-000000000000";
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
    expect(LEAD_NOTE_MAX_LENGTH).toBe(DB_NOTE_MAX);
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
    staff_links_checked: { results: [{ id: ID, url: "https://a.example", ok: true }] },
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
    expect(SOFT_DELETE_AREA).toEqual({ brand: "clients", model: "catalogue" });
    expect(sql).toMatch(
      /function public\.admin_set_brand_link_market[\s\S]*?app_auth\.require_staff\('clients', 'w'\)/,
    );
  });

  it("has one entry per RPC, and nothing else", () => {
    expect(
      Object.values(ACTIONS)
        .map((a) => a.rpc)
        .sort(),
    ).toEqual([
      "admin_add_brand_market",
      "admin_add_car_market",
      "admin_add_lead_note",
      "admin_export_leads",
      "admin_hide_staff_link",
      "admin_recycle_bin",
      "admin_remove_brand_market",
      "admin_remove_car_market",
      "admin_restore",
      "admin_reveal_lead_contact",
      "admin_save_staff_link",
      "admin_set_brand_link_market",
      "admin_set_car_market_configurator",
      "admin_set_lead_status",
      "admin_soft_delete",
      "admin_staff_links_checked",
    ]);
  });
});
