// The grants the migrations make by name, read from supabase/migrations itself (parsed, never
// copied): what a role may SELECT, table by table or column by column, and EXECUTE. The live
// project's default privileges give anon and authenticated nothing on a new public table, so on the
// live project these by-name grants are all that role holds (supabase/README.md). Two users:
//   - the fake stack (server.mjs), which refuses anything else the way PostgREST does;
//   - the admin's read contract test (lib/grants/grants.contract.test.ts), which checks every
//     column the admin reads as the signed-in person against them.
//
// Read: the top-level GRANT and REVOKE statements, file by file in name order (the order the CLI
// applies them). A REVOKE takes away what an earlier GRANT gave; a table-level REVOKE takes the
// column grants for that privilege with it, as in Postgres. What happens to an object moves its
// grants as Postgres does: DROP TABLE, VIEW, FUNCTION or SCHEMA takes them away, as does ALTER
// TABLE ... DROP COLUMN for that column; RENAME (of a table, a column or a function) and SET
// SCHEMA move them. Not read, on purpose:
//   - a GRANT inside dollar quotes (a function body, a DO block): it may be conditional, so it
//     doesn't count, and the contract test fails until the migration makes it at the top level. A
//     REVOKE or DROP there does count (see applyHiddenRevokes), and a REVOKE in dynamic SQL
//     throws. A RENAME there is not followed;
//   - what DROP ... CASCADE drops besides the object it names (a dependent view keeps its grants
//     here): drop each object by name;
//   - grants to PUBLIC or to another role: only a grant to the role by name counts;
//   - default privileges: the live project's give anon and authenticated nothing.
// A schema-wide GRANT (ON ALL TABLES or ALL FUNCTIONS IN SCHEMA) can't be modelled without every
// table's history, so it throws: grant by name. Functions are matched by name, not signature: a
// grant to one signature counts for every one, and dropping one drops the grant for all.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_DIR = path.resolve(HERE, "../../../../supabase/migrations");

const TABLE_PRIVILEGES = [
  "select",
  "insert",
  "update",
  "delete",
  "truncate",
  "references",
  "trigger",
  "maintain",
];
// The privileges Postgres grants by column.
const COLUMN_PRIVILEGES = new Set(["select", "insert", "update", "references"]);

/**
 * The SQL with comments removed and string literals and dollar-quoted bodies blanked, so only the
 * top-level statements stay readable. Statement boundaries (;) inside the blanked parts are gone.
 * Each dollar-quoted body's text is pushed to `bodies`, when given.
 */
export function stripSql(sql, bodies = []) {
  let out = "";
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    const next = sql[i + 1];
    // E'...': an escape string, where a backslash escapes the next character (\' included).
    if (
      c === "'" &&
      (sql[i - 1] === "E" || sql[i - 1] === "e") &&
      !/[A-Za-z0-9_$]/.test(sql[i - 2] ?? "")
    ) {
      i++;
      while (i < sql.length) {
        if (sql[i] === "\\") i += 2;
        else if (sql[i] === "'" && sql[i + 1] === "'") i += 2;
        else if (sql[i] === "'") break;
        else i++;
      }
      i++;
      out += "''";
      continue;
    }
    if (c === "-" && next === "-") {
      const end = sql.indexOf("\n", i);
      i = end === -1 ? sql.length : end;
      continue;
    }
    if (c === "/" && next === "*") {
      let depth = 1;
      i += 2;
      while (i < sql.length && depth > 0) {
        if (sql[i] === "/" && sql[i + 1] === "*") (depth++, (i += 2));
        else if (sql[i] === "*" && sql[i + 1] === "/") (depth--, (i += 2));
        else i++;
      }
      out += " ";
      continue;
    }
    if (c === "'") {
      i++;
      while (i < sql.length) {
        if (sql[i] === "'" && sql[i + 1] === "'") i += 2;
        else if (sql[i] === "'") break;
        else i++;
      }
      i++;
      out += "''";
      continue;
    }
    if (c === '"') {
      const end = sql.indexOf('"', i + 1);
      const stop = end === -1 ? sql.length : end + 1;
      out += sql.slice(i, stop);
      i = stop;
      continue;
    }
    if (c === "$") {
      const tag = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i, i + 64));
      if (tag) {
        const end = sql.indexOf(tag[0], i + tag[0].length);
        bodies.push(sql.slice(i + tag[0].length, end === -1 ? sql.length : end));
        i = end === -1 ? sql.length : end + tag[0].length;
        out += " $body$ ";
        continue;
      }
    }
    out += c;
    i++;
  }
  return out;
}

/** Splits on commas outside parentheses. */
function splitTop(text) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") depth--;
    else if (text[i] === "," && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((p) => p.trim()).filter(Boolean);
}

const unquote = (name) => name.replace(/"/g, "");

/** schema.name, public when the statement doesn't name one. */
function qualify(name) {
  const plain = unquote(name.trim());
  return plain.includes(".") ? plain : `public.${plain}`;
}

/** ["select", ["a", "b"]] or ["update", null] for each item of a privilege list. */
function privilegeItems(list) {
  return splitTop(list).map((item) => {
    const m = /^([a-z ]+?)\s*(?:\(([^)]*)\))?$/.exec(item);
    if (!m) throw new Error(`can't read the privilege "${item}"`);
    const name = m[1].trim() === "all privileges" ? "all" : m[1].trim();
    const columns = m[2] === undefined ? null : splitTop(m[2]).map(unquote);
    return [name, columns];
  });
}

/** The objects of an ON clause: { kind: "table" | "function" | "other" | "schema-wide", names }. */
function objectsOf(clause) {
  const wide = /^all (tables|functions|procedures|routines|sequences) in schema (.+)$/.exec(clause);
  if (wide) return { kind: "schema-wide", what: wide[1], names: splitTop(wide[2]).map(unquote) };
  const typed =
    /^(table|function|procedure|routine|sequence|schema|type|domain|database|language|tablespace|foreign data wrapper|foreign server|large object|parameter)\s+(.+)$/.exec(
      clause,
    );
  const kind = typed ? typed[1] : "table";
  const rest = typed ? typed[2] : clause;
  if (kind === "table") return { kind, names: splitTop(rest).map(qualify) };
  if (kind === "function" || kind === "procedure" || kind === "routine")
    return { kind: "function", names: splitTop(rest).map((f) => qualify(f.replace(/\(.*$/s, ""))) };
  return { kind: "other", names: [] };
}

function entry(state, table) {
  let e = state.tables.get(table);
  if (!e) {
    e = { table: new Set(), columns: new Map() };
    state.tables.set(table, e);
  }
  return e;
}

/** Moves a table's grants to a new name (a rename, or a new schema). */
function moveTable(state, from, to) {
  const e = state.tables.get(from);
  state.tables.delete(from);
  if (e) state.tables.set(to, e);
}

/** DROP, ALTER ... DROP COLUMN, RENAME and SET SCHEMA: what they do to the grants. True if handled. */
function applyLifecycle(state, s) {
  const drop =
    /^drop (table|view|materialized view|foreign table|function|procedure|routine|schema) (?:if exists )?(.+?)(?: cascade| restrict)?$/.exec(
      s,
    );
  if (drop) {
    const [, kind, list] = drop;
    if (kind === "schema") {
      const schemas = splitTop(list).map(unquote);
      for (const table of [...state.tables.keys()])
        if (schemas.includes(table.split(".")[0])) state.tables.delete(table);
      for (const fn of [...state.functions])
        if (schemas.includes(fn.split(".")[0])) state.functions.delete(fn);
    } else if (kind === "function" || kind === "procedure" || kind === "routine") {
      for (const f of splitTop(list)) state.functions.delete(qualify(f.replace(/\(.*$/s, "")));
    } else {
      for (const t of splitTop(list)) state.tables.delete(qualify(t));
    }
    return true;
  }
  const alterFn =
    /^alter (?:function|procedure|routine) (\S+?)(?:\s*\(.*\))? (rename to|set schema) (\S+)$/s.exec(
      s,
    );
  if (alterFn) {
    const [, name, action, target] = alterFn;
    const from = qualify(name);
    if (state.functions.delete(from)) {
      const [schema, plain] = from.split(".");
      state.functions.add(
        action === "rename to" ? `${schema}.${unquote(target)}` : `${unquote(target)}.${plain}`,
      );
    }
    return true;
  }
  const alter =
    /^alter (?:table|view|materialized view|foreign table) (?:if exists )?(?:only )?(\S+) (.+)$/.exec(
      s,
    );
  if (!alter) return false;
  const table = qualify(alter[1]);
  const [schema, plain] = table.split(".");
  const rest = alter[2];
  const renameTo = /^rename to (\S+)$/.exec(rest);
  if (renameTo) return (moveTable(state, table, `${schema}.${unquote(renameTo[1])}`), true);
  const setSchema = /^set schema (\S+)$/.exec(rest);
  if (setSchema) return (moveTable(state, table, `${unquote(setSchema[1])}.${plain}`), true);
  const renameColumn = /^rename (?:column )?(\S+) to (\S+)$/.exec(rest);
  if (renameColumn && renameColumn[1] !== "constraint") {
    const [from, to] = [unquote(renameColumn[1]), unquote(renameColumn[2])];
    for (const set of state.tables.get(table)?.columns.values() ?? [])
      if (set.delete(from)) set.add(to);
    return true;
  }
  for (const action of splitTop(rest)) {
    const dropColumn = /^drop (?:column )?(?:if exists )?(\S+)(?: cascade| restrict)?$/.exec(
      action,
    );
    if (!dropColumn || dropColumn[1] === "constraint") continue;
    for (const set of state.tables.get(table)?.columns.values() ?? [])
      set.delete(unquote(dropColumn[1]));
  }
  return true;
}

function applyStatement(state, statement, role, where) {
  const s = statement.replace(/\s+/g, " ").trim().toLowerCase();
  if (applyLifecycle(state, s)) return;
  const grant = /^grant (.+?) on (.+?) to (.+?)(?: with grant option)?(?: granted by .+)?$/.exec(s);
  const revoke =
    /^revoke (grant option for )?(.+?) on (.+?) from (.+?)(?: granted by \S+)?(?: cascade| restrict)?$/.exec(
      s,
    );
  // REVOKE GRANT OPTION FOR takes away only the right to pass the privilege on.
  if (revoke?.[1]) return;
  const m = grant ?? (revoke ? [revoke[0], revoke[2], revoke[3], revoke[4]] : null);
  if (!m) return;
  const grantees = splitTop(m[3]).map(unquote);
  if (!grantees.includes(role)) return;
  const objects = objectsOf(m[2]);
  const items = privilegeItems(m[1]);
  if (objects.kind === "schema-wide") {
    if (grant)
      throw new Error(
        `${where}: a schema-wide grant to ${role} ("on all ${objects.what} in schema") can't be ` +
          "checked by name. Grant each table or function by name.",
      );
    // A schema-wide revoke takes the privilege from every table or function granted so far.
    if (objects.what === "tables") {
      for (const [table, e] of state.tables) {
        if (!objects.names.includes(table.split(".")[0])) continue;
        for (const [name] of items) revokeTable(e, name, null);
      }
    } else if (objects.what !== "sequences") {
      for (const fn of [...state.functions])
        if (objects.names.includes(fn.split(".")[0])) state.functions.delete(fn);
    }
    return;
  }
  if (objects.kind === "function") {
    const executes = items.some(([name]) => name === "execute" || name === "all");
    if (!executes) return;
    for (const fn of objects.names) {
      if (grant) state.functions.add(fn);
      else state.functions.delete(fn);
    }
    return;
  }
  if (objects.kind !== "table") return;
  for (const table of objects.names) {
    const e = entry(state, table);
    for (const [name, columns] of items) {
      if (grant) grantTable(e, name, columns);
      else revokeTable(e, name, columns);
    }
  }
}

function privilegesOf(name, columns) {
  if (name !== "all") return [name];
  return columns ? TABLE_PRIVILEGES.filter((p) => COLUMN_PRIVILEGES.has(p)) : TABLE_PRIVILEGES;
}

function grantTable(e, name, columns) {
  for (const priv of privilegesOf(name, columns)) {
    if (!columns) {
      e.table.add(priv);
      continue;
    }
    const set = e.columns.get(priv) ?? new Set();
    for (const c of columns) set.add(c);
    e.columns.set(priv, set);
  }
}

function revokeTable(e, name, columns) {
  for (const priv of privilegesOf(name, columns)) {
    if (!columns) {
      // A table-level REVOKE also revokes that privilege on every column.
      e.table.delete(priv);
      e.columns.delete(priv);
      continue;
    }
    // A column REVOKE leaves a table-level grant as it is.
    const set = e.columns.get(priv);
    for (const c of columns) set?.delete(c);
  }
}

/**
 * The REVOKEs inside function bodies and DO blocks (and the bodies nested in them), applied after
 * the file's top-level statements: a REVOKE only takes away, so applying it late can make a
 * re-grant later in the same file read as missing (a false alarm), never keep a grant live lacks.
 * A REVOKE in dynamic SQL (inside a string) can't be read, so it throws, unless it takes away write
 * privileges only (see below).
 */
function applyHiddenRevokes(state, bodies, role, file) {
  for (const body of bodies) {
    for (const literal of body.match(/'(?:[^']|'')*'/g) ?? []) {
      // A whole statement, or the start of one built from pieces ('revoke all on ' || t || ...).
      if (!/\brevoke\s[\s\S]*\sfrom\s/i.test(literal) && !/^'\s*revoke\b/i.test(literal)) continue;
      // A dynamic REVOKE of write privileges only (insert, update, delete, truncate): its tables and
      // roles can't be read, so take those privileges from every table in the model. That can only
      // remove; and the model answers reads (canSelect) and calls (canExecute), which no write
      // privilege changes, so it can't hide a grant live lacks. Anything else still fails loudly.
      const writes =
        /^'\s*revoke\s+((?:insert|update|delete|truncate)(?:\s*,\s*(?:insert|update|delete|truncate))*)\s+on\b/i.exec(
          literal,
        );
      if (writes) {
        const privileges = writes[1].toLowerCase().split(/\s*,\s*/);
        for (const e of state.tables.values())
          for (const priv of privileges) {
            e.table.delete(priv);
            e.columns.delete(priv);
          }
        continue;
      }
      {
        throw new Error(
          `${file}: a REVOKE in dynamic SQL can't be read here, so a grant it takes away would ` +
            "still count. Revoke by name, in the migration's own SQL.",
        );
      }
    }
    const nested = [];
    for (const statement of stripSql(body, nested).split(";")) {
      // REVOKE and DROP only take away, so they are safe to apply from a body.
      const at = statement.search(
        /\b(?:revoke|drop (?:table|view|materialized view|foreign table|function|procedure|routine|schema))\s/i,
      );
      if (at !== -1) applyStatement(state, statement.slice(at), role, file);
    }
    applyHiddenRevokes(state, nested, role, file);
  }
}

/**
 * The by-name grants to `role`, from migration texts in apply order: [{ file, sql }]. Throws on a
 * statement it can't model (a schema-wide grant to the role, an unreadable privilege list, a
 * REVOKE in dynamic SQL).
 */
export function parseGrants(migrations, role = "authenticated") {
  const state = { tables: new Map(), functions: new Set() };
  for (const { file, sql } of migrations) {
    const bodies = [];
    const statements = stripSql(sql, bodies).split(";");
    for (const statement of statements) applyStatement(state, statement, role, file);
    applyHiddenRevokes(state, bodies, role, file);
  }
  return grantsView(state, role);
}

function grantsView(state, role) {
  const key = (table) => qualify(table);
  return {
    role,
    /** May `role` select `column` of `table` ("*": every column, which needs the table-level grant)? */
    canSelect(table, column) {
      const e = state.tables.get(key(table));
      if (!e) return false;
      if (e.table.has("select")) return true;
      if (column === "*") return false;
      return e.columns.get("select")?.has(column) ?? false;
    },
    /** May `role` execute this function (by name: any of its signatures granted by name)? */
    canExecute(fn) {
      return state.functions.has(key(fn));
    },
    /** What `role` may select of `table`: "all" (table level), or the granted columns. */
    selectable(table) {
      const e = state.tables.get(key(table));
      if (!e) return [];
      if (e.table.has("select")) return "all";
      return [...(e.columns.get("select") ?? [])].sort();
    },
  };
}

/** The by-name grants to `role` in every migration in `dir`, in the order the CLI applies them. */
export function readGrants({ role = "authenticated", dir = MIGRATIONS_DIR } = {}) {
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  return parseGrants(
    files.map((file) => ({ file, sql: readFileSync(path.join(dir, file), "utf8") })),
    role,
  );
}
