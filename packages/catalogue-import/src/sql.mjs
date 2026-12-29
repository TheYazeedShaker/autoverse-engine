// @ts-check
import { createHash } from "node:crypto";
import { TABLES } from "./plan.mjs";
import { snapshotExpression } from "./snapshot.mjs";

/** @typedef {import("./plan.mjs").Plan} Plan @typedef {import("./plan.mjs").Table} Table */

/** The columns the import writes, with their types. It writes no other. @type {Record<Table, Record<string, string>>} */
const COLUMNS = {
  brands: { id: "uuid", slug: "text", name: "text", status: "public.brand_status" },
  brand_markets: {
    id: "uuid",
    brand_id: "uuid",
    market_code: "text",
    currency: "text",
    locale: "text",
    rtl: "boolean",
    live: "boolean",
  },
  models: {
    id: "uuid",
    brand_id: "uuid",
    slug: "text",
    name_en: "text",
    name_ar: "text",
    order_index: "integer",
    asset_base_path: "text",
    sale_status: "text",
    enhanced_url: "text",
    publish_state: "public.publish_state",
  },
  trims: {
    id: "uuid",
    brand_id: "uuid",
    model_id: "uuid",
    slug: "text",
    name_en: "text",
    name_ar: "text",
    fuel: "text",
    order_index: "integer",
    publish_state: "public.publish_state",
  },
  vocabulary_registry: {
    id: "text",
    kind: "public.option_kind",
    display_en: "text",
    display_ar: "text",
  },
  option_assignments: {
    id: "uuid",
    brand_id: "uuid",
    model_id: "uuid",
    kind: "public.option_kind",
    vocabulary_id: "text",
    display_en: "text",
    display_ar: "text",
    swatch_hex: "text",
    swatch_hex_2: "text",
    all_trims: "boolean",
    trim_ids: "uuid[]",
    order_index: "integer",
    selectable: "boolean",
    unavailable_reason_en: "text",
  },
  trim_prices: {
    id: "uuid",
    brand_id: "uuid",
    trim_id: "uuid",
    market_code: "text",
    price_amount: "numeric",
    on_request: "boolean",
  },
  option_prices: {
    id: "uuid",
    brand_id: "uuid",
    option_assignment_id: "uuid",
    market_code: "text",
    price_amount: "numeric",
    on_request: "boolean",
  },
  configurator_configs: {
    id: "uuid",
    brand_id: "uuid",
    model_id: "uuid",
    version: "integer",
    document: "jsonb",
  },
  legacy_ids: {
    id: "uuid",
    system: "text",
    kind: "text",
    legacy_key: "text",
    brand_id: "uuid",
    model_id: "uuid",
    trim_id: "uuid",
    vocabulary_id: "text",
  },
};

/** What an update may change. Never an id, an owner, a slug, or whether something is published. @type {Partial<Record<Table, string[]>>} */
const UPDATABLE = {
  brands: ["name"],
  models: ["name_en", "name_ar", "order_index", "asset_base_path", "sale_status", "enhanced_url"],
  trims: ["name_en", "name_ar", "fuel", "order_index"],
  option_assignments: [
    "display_en",
    "display_ar",
    "swatch_hex",
    "swatch_hex_2",
    "all_trims",
    "trim_ids",
    "order_index",
    "selectable",
    "unavailable_reason_en",
  ],
  trim_prices: ["price_amount", "on_request"],
  option_prices: ["price_amount", "on_request"],
};

/** @param {string} text */
const literal = (text) => `'${text.replaceAll("'", "''")}'`;

/** The writes alone, with no transaction around them. @param {Plan} plan @returns {string} */
export function importStatements(plan) {
  /** @type {string[]} */
  const out = [];
  for (const table of TABLES) {
    const columns = Object.entries(COLUMNS[table]);
    const names = columns.map(([c]) => c);
    const shape = columns.map(([c, type]) => `${c} ${type}`).join(", ");
    /** @param {Array<Record<string, unknown>>} rows */
    const from = (rows) => {
      const lines = rows.map((r) =>
        JSON.stringify(Object.fromEntries(names.map((n) => [n, r[n] ?? null]))),
      );
      return `pg_catalog.jsonb_to_recordset(${literal(`[\n${lines.join(",\n")}\n]`)}::jsonb) as x(${shape})`;
    };
    if (plan.inserts[table].length > 0) {
      out.push(
        `insert into public.${table} (${names.join(", ")})\nselect ${names.map((n) => `x.${n}`).join(", ")} from ${from(plan.inserts[table])};`,
      );
    }
    if (plan.updates[table].length > 0) {
      const set = UPDATABLE[table];
      if (!set) throw new Error(`the import never updates public.${table}`);
      out.push(
        `update public.${table} t set ${set.map((c) => `${c} = x.${c}`).join(", ")}\nfrom ${from(plan.updates[table])}\nwhere t.id = x.id;`,
      );
    }
  }
  return `${out.join("\n\n")}\n`;
}

/** Names the plan the owner read: the same data, database and answers always give the same one. @param {Plan} plan */
export const fingerprint = (plan) =>
  createHash("sha256").update(importStatements(plan)).digest("hex").slice(0, 12);

/**
 * All or nothing: one transaction, one run at a time, and it stops if the database has changed
 * since the plan was made.
 * @param {Plan} plan @param {Record<string, boolean>} present @param {string} snapshotHash
 */
export function importScript(plan, present, snapshotHash) {
  return `begin;
set local search_path = '';
set local lock_timeout = '2s';
set local statement_timeout = '60s';
select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('catalogue-import'));
lock table ${TABLES.map((t) => `public.${t}`).join(", ")} in share row exclusive mode;
select pg_catalog.set_config('app.trace_id', 'catalogue-import-${fingerprint(plan)}', true);
do $check$
begin
  if pg_catalog.md5((${snapshotExpression(present)})::text) <> '${snapshotHash}' then
    raise exception 'the database changed after the dry run: nothing was imported, do the dry run again';
  end if;
end
$check$;

${importStatements(plan)}
commit;
`;
}
