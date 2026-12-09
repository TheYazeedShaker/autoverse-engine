// The objects later Engine migrations add to the four adopted schemas (later-objects.json), read
// from the one file that holds them. The drift check expects them on the live side once applied.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ADOPTED_SCHEMAS } from "./dump.mjs";

export const LATER_PATH = fileURLToPath(new URL("../later-objects.json", import.meta.url));

// The kinds the drift check can expect by presence alone. Not policies (the drift check compares
// policy expressions against the baseline only, so a listed one could never match) and not
// functions (their prosecdef and proconfig would go unchecked): refused until it supports them.
const KINDS = [
  "table",
  "view",
  "matview",
  "sequence",
  "type",
  "index",
  "constraint",
  "trigger",
  "rls",
];

/**
 * @typedef {{ migration: string, objects: string[] }} LaterMigration
 * @returns {LaterMigration[]}
 */
export function loadLaterObjects(path = LATER_PATH) {
  const data = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(data.migrations)) {
    throw new Error("later-objects.json: migrations must be a list");
  }
  const seen = new Set();
  for (const m of data.migrations) {
    if (!/^\d{14}_[a-z0-9_]+\.sql$/.test(m.migration ?? "")) {
      throw new Error(`later-objects.json: unreadable migration name ${m.migration}`);
    }
    if (!Array.isArray(m.objects) || m.objects.length === 0) {
      throw new Error(`later-objects.json: ${m.migration} lists no objects`);
    }
    for (const key of m.objects) {
      const parts = /^([a-z]+) ([a-z_]+)\.(.+)$/.exec(key);
      if (!parts || !KINDS.includes(parts[1]) || !ADOPTED_SCHEMAS.includes(parts[2])) {
        throw new Error(`later-objects.json: unreadable object key ${key}`);
      }
      if (seen.has(key)) throw new Error(`later-objects.json: ${key} is listed twice`);
      seen.add(key);
    }
  }
  return data.migrations;
}
