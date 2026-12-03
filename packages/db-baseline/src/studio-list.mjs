// The AI Studio's closed list (ADR 0027 decision 10), read from the one file that holds it.
// Matching is exact: schema + name + identity argument types for functions, schema + name + kind
// for relations. There is no name pattern anywhere, so no Engine object can escape a rule by its
// name, and an overload that isn't listed is not skipped.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const LIST_PATH = fileURLToPath(new URL("../studio-objects.json", import.meta.url));

/** @returns {StudioList} */
export function loadStudioList(path = LIST_PATH) {
  return validate(JSON.parse(readFileSync(path, "utf8")));
}

/**
 * @typedef {{ schema: string, name: string, args: string }} FunctionRef
 * @typedef {{ schema: string, name: string, kind: "table" | "view" | "sequence" | "matview" }} RelationRef
 * @typedef {{
 *   role: string,
 *   studioSchemas: string[],
 *   functions: FunctionRef[],
 *   relations: RelationRef[],
 *   shared: {
 *     schemaUsage: string[],
 *     functions: (FunctionRef & { studioAppExecute: boolean })[],
 *     relations: RelationRef[],
 *   },
 * }} StudioList
 */
export function validate(list) {
  const fail = (msg) => {
    throw new Error(`studio-objects.json: ${msg}`);
  };
  if (list.role !== "studio_app") fail("role must be studio_app");
  if (!Array.isArray(list.studioSchemas)) fail("studioSchemas must be a list");
  const kinds = new Set(["table", "view", "sequence", "matview"]);
  for (const f of [...list.functions, ...list.shared.functions]) {
    if (!f.schema || !f.name || typeof f.args !== "string") fail(`incomplete function ${f.name}`);
    if (/[%*?]/.test(f.name + f.args)) fail(`no patterns: ${f.name}`);
  }
  for (const r of [...list.relations, ...list.shared.relations]) {
    if (!r.schema || !r.name || !kinds.has(r.kind)) fail(`incomplete relation ${r.name}`);
    if (/[%*?]/.test(r.name)) fail(`no patterns: ${r.name}`);
  }
  // Nothing is both the Studio's own and shared.
  const own = new Set([
    ...list.functions.map(functionKey),
    ...list.relations.map((r) => relationKey(r.schema, r.name, r.kind)),
  ]);
  for (const f of list.shared.functions) if (own.has(functionKey(f))) fail(`${f.name} is on both`);
  for (const r of list.shared.relations)
    if (own.has(relationKey(r.schema, r.name, r.kind))) fail(`${r.name} is on both`);
  return list;
}

export function functionKey({ schema, name, args }) {
  return `function ${schema}.${name}(${normaliseArgs(args)})`;
}

export function relationKey(schema, name, kind) {
  return `${kind} ${schema}.${name}`;
}

/** "uuid,uuid" and "uuid, uuid" are the same signature. */
export function normaliseArgs(args) {
  return args
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean)
    .join(", ");
}

/** The matchers the generator and the drift check use. */
export function studioMatcher(list) {
  const functions = new Set(list.functions.map(functionKey));
  const relations = new Set(list.relations.map((r) => relationKey(r.schema, r.name, r.kind)));
  const tablesAndViews = new Set(
    list.relations.filter((r) => r.kind !== "sequence").map((r) => `${r.schema}.${r.name}`),
  );
  const schemas = new Set(list.studioSchemas);
  return {
    isFunction: (schema, name, args) =>
      schemas.has(schema) || functions.has(functionKey({ schema, name, args })),
    isRelation: (schema, name, kind) =>
      schemas.has(schema) || relations.has(relationKey(schema, name, kind)),
    /** For indexes, constraints, triggers, RLS and policies: is their table the Studio's? */
    ownsTable: (schema, table) => schemas.has(schema) || tablesAndViews.has(`${schema}.${table}`),
  };
}
