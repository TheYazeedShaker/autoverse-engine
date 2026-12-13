// The role x area table, read from A2's migration itself, so the fake answers staff_role_for exactly
// as the database's seed says (supabase/migrations/20261203120000_db2_staff_identity_and_audit.sql,
// section 4). Parsed, never copied: a change to the seed shows up here, and in the tests built on it.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const A2_MIGRATION = path.resolve(
  HERE,
  "../../../../supabase/migrations/20261203120000_db2_staff_identity_and_audit.sql",
);

/** { roles: [...in column order], areas: [...], access: { role: { area: 'rw'|'r'|'none' } }, labels: { role: label }, enumRoles: [...] } */
export function readRoleMatrix(file = A2_MIGRATION) {
  const sql = readFileSync(file, "utf8");
  const seed = sql.slice(sql.indexOf("insert into app_auth.role_area_access"));
  const rows = [...seed.matchAll(/\('([a-z]+)',\s*array\[([^\]]+)\]\)/g)].map((m) => ({
    area: m[1],
    cells: [...m[2].matchAll(/'([^']*)'/g)].map((c) => c[1]),
  }));
  const order = /cross join unnest\(array\[([^\]]+)\]::public\.platform_role\[\]\)/.exec(seed);
  if (!order || rows.length === 0)
    throw new Error("can't find the role x area seed in the A2 migration");
  const roles = [...order[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  const access = Object.fromEntries(roles.map((r) => [r, {}]));
  for (const { area, cells } of rows) {
    if (cells.length !== roles.length)
      throw new Error(`area ${area}: ${cells.length} cells for ${roles.length} roles`);
    cells.forEach((cell, i) => {
      access[roles[i]][area] = cell === "-" ? "none" : cell;
    });
  }
  const enumMatch = /create type public\.platform_role as enum \(([^)]+)\)/.exec(sql);
  const enumRoles = enumMatch ? [...enumMatch[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]) : [];
  const labels = {};
  const rolesSeed = sql.slice(sql.indexOf("insert into app_auth.staff_roles"));
  for (const m of rolesSeed.matchAll(/\('([a-z_]+)',\s*'[a-z]+',\s*'([^']+)',/g)) {
    if (!(m[1] in labels)) labels[m[1]] = m[2];
    if (Object.keys(labels).length === roles.length) break;
  }
  const areasSeed = sql.slice(sql.indexOf("insert into app_auth.staff_areas"));
  const areaOrder = [];
  const areaLabels = {};
  for (const m of areasSeed.matchAll(/\('([a-z]+)',\s+'((?:[^']|'')*)'/g)) {
    if (areaOrder.length === rows.length) break;
    areaOrder.push(m[1]);
    areaLabels[m[1]] = m[2].replace(/''/g, "'");
  }
  return {
    roles,
    areas: rows.map((r) => r.area),
    areaOrder,
    areaLabels,
    access,
    labels,
    enumRoles,
  };
}

/** May this role read ('r') or change ('w') this area? As app_auth.staff_may. */
export function mayAccess(matrix, role, area, want) {
  const cell = matrix.access[role]?.[area];
  if (want === "r") return cell === "r" || cell === "rw";
  if (want === "w") return cell === "rw";
  return false;
}
