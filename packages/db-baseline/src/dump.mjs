// Reads a plain-format `pg_dump --schema-only` file into its entries (ADR 0027 decision 2).
//
// pg_dump writes every object under a header:
//
//   --
//   -- Name: <name>; Type: <TYPE>; Schema: <schema>; Owner: <owner>
//   --
//
// The body runs to the next header. Nothing here connects to a database: the generator and the
// drift check both work on dump files, so neither needs a credential.

const HEADER = /^-- Name: (.*); Type: ([^;]+); Schema: ([^;]+); Owner: ?(.*)$/;

/** The four schemas the baseline adopts. */
export const ADOPTED_SCHEMAS = ["accounts", "analytics", "brochures", "ops"];

/**
 * Split a dump into entries, in dump order (which pg_dump sorts by dependency).
 * @param {string} text
 * @returns {{ preamble: string, entries: Entry[] }}
 *
 * @typedef {{ name: string, type: string, schema: string, owner: string, body: string }} Entry
 */
export function parseDump(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const entries = [];
  const preamble = [];
  let current = null;
  let bodyLines = [];

  const flush = () => {
    if (current) entries.push({ ...current, body: trimBody(bodyLines) });
    bodyLines = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const header = HEADER.exec(line);
    if (header && lines[i - 1] === "--" && lines[i + 1] === "--") {
      // The "--" line before this header already went into the previous body; drop it.
      if (current) bodyLines.pop();
      else preamble.pop();
      flush();
      current = {
        name: header[1],
        type: header[2],
        schema: header[3],
        owner: header[4].trim(),
      };
      i += 1; // skip the closing "--"
      continue;
    }
    if (/^-- PostgreSQL database dump complete/.test(line)) {
      if (current) bodyLines.pop(); // the "--" before it
      flush();
      current = null;
      continue;
    }
    if (current) bodyLines.push(line);
    else preamble.push(line);
  }
  flush();
  return { preamble: preamble.join("\n"), entries };
}

function trimBody(lines) {
  const kept = lines.filter((l) => !/^\\(un)?restrict /.test(l));
  return kept.join("\n").trim();
}

/** Split an entry body into its SQL statements (top level `;` at a line end). */
export function statements(body) {
  const out = [];
  let buf = [];
  let dollar = null;
  for (const line of body.split("\n")) {
    buf.push(line);
    // Track dollar quoting so a `;` inside a function body never ends a statement.
    const tags = line.match(/\$[A-Za-z_]*\$/g) ?? [];
    for (const tag of tags) {
      if (dollar === null) dollar = tag;
      else if (tag === dollar) dollar = null;
    }
    if (dollar === null && /;\s*$/.test(line)) {
      const stmt = buf.join("\n").trim();
      if (stmt) out.push(stmt);
      buf = [];
    }
  }
  const rest = buf.join("\n").trim();
  if (rest) out.push(rest);
  return out;
}

/** True for the `ALTER ... OWNER TO ...` lines pg_dump writes after each object. */
export function isOwnerStatement(stmt) {
  return /^ALTER [A-Z ]+ .* OWNER TO [^;]+;$/s.test(stmt) && !/\n\s*\S/.test(stmt.trim());
}

/** An identifier as SQL writes it: bare when it can be, double-quoted otherwise. */
export function quoteIdent(name) {
  if (/^[a-z_][a-z0-9_]*$/.test(name) && !RESERVED.has(name)) return name;
  return `"${name.replace(/"/g, '""')}"`;
}

/** A SQL string literal. */
export function literal(text) {
  return `'${text.replace(/'/g, "''")}'`;
}

const RESERVED = new Set([
  "all",
  "analyse",
  "analyze",
  "and",
  "any",
  "array",
  "as",
  "asc",
  "case",
  "cast",
  "check",
  "collate",
  "column",
  "constraint",
  "create",
  "default",
  "desc",
  "distinct",
  "do",
  "else",
  "end",
  "except",
  "false",
  "for",
  "foreign",
  "from",
  "grant",
  "group",
  "having",
  "in",
  "into",
  "leading",
  "limit",
  "not",
  "null",
  "offset",
  "on",
  "only",
  "or",
  "order",
  "primary",
  "references",
  "select",
  "table",
  "then",
  "to",
  "true",
  "union",
  "unique",
  "user",
  "using",
  "when",
  "where",
  "with",
]);

/**
 * What an entry is, and which relation it hangs off (for stripping the Studio's objects with
 * everything that belongs to them).
 * @param {Entry} e
 * @returns {{ kind: string, key: string, schema: string, name: string, args?: string, table?: string }}
 */
export function describe(e) {
  const schema = e.schema;
  switch (e.type) {
    case "SCHEMA":
      return { kind: "schema", key: `schema ${e.name}`, schema: e.name, name: e.name };
    case "FUNCTION":
    case "PROCEDURE":
    case "AGGREGATE": {
      const m = /^(.+?)\((.*)\)$/.exec(e.name);
      if (!m) throw new Error(`unreadable function header: ${e.name}`);
      return {
        kind: "function",
        key: `function ${schema}.${m[1]}(${m[2]})`,
        schema,
        name: m[1],
        args: m[2],
      };
    }
    case "TABLE":
      return { kind: "table", key: `table ${schema}.${e.name}`, schema, name: e.name };
    case "VIEW":
      return { kind: "view", key: `view ${schema}.${e.name}`, schema, name: e.name };
    case "MATERIALIZED VIEW":
      return { kind: "matview", key: `matview ${schema}.${e.name}`, schema, name: e.name };
    case "SEQUENCE": {
      const table = /^ALTER TABLE (?:ONLY )?([^\s]+) ALTER COLUMN/m.exec(e.body)?.[1];
      return {
        kind: "sequence",
        key: `sequence ${schema}.${e.name}`,
        schema,
        name: e.name,
        table: table ? unqualify(table, schema) : undefined,
      };
    }
    case "TYPE":
    case "DOMAIN":
      return { kind: "type", key: `type ${schema}.${e.name}`, schema, name: e.name };
    case "INDEX": {
      const table = /\sON (?:ONLY )?([^\s]+) USING/.exec(e.body)?.[1];
      if (!table) throw new Error(`unreadable index: ${schema}.${e.name}`);
      return {
        kind: "index",
        key: `index ${schema}.${e.name}`,
        schema,
        name: e.name,
        table: unqualify(table, schema),
      };
    }
    case "CONSTRAINT":
    case "FK CONSTRAINT":
    // pg_dump writes a NOT VALID check (A10's daily_model_stats_model_uuid_brand_ck) as its own
    // entry of this type, outside its table's CREATE TABLE.
    case "CHECK CONSTRAINT":
    case "TRIGGER":
    case "POLICY": {
      const [table, ...rest] = e.name.split(" ");
      const name = rest.join(" ");
      const kind = e.type === "TRIGGER" ? "trigger" : e.type === "POLICY" ? "policy" : "constraint";
      return { kind, key: `${kind} ${schema}.${table}.${name}`, schema, name, table };
    }
    case "ROW SECURITY":
      return { kind: "rls", key: `rls ${schema}.${e.name}`, schema, name: e.name, table: e.name };
    case "COMMENT":
      return { kind: "comment", key: `comment ${schema}.${e.name}`, schema, name: e.name };
    case "ACL":
      return { kind: "acl", key: `acl ${schema}.${e.name}`, schema, name: e.name };
    case "DEFAULT ACL":
      return { kind: "default-acl", key: `default-acl ${schema}.${e.name}`, schema, name: e.name };
    default:
      // Fail closed: a kind of object this generator has never seen is not guessed at.
      throw new Error(`unknown dump entry type "${e.type}" for ${schema}.${e.name}`);
  }
}

function unqualify(qualified, schema) {
  const prefix = `${quoteIdent(schema)}.`;
  const bare = qualified.startsWith(prefix) ? qualified.slice(prefix.length) : qualified;
  return bare.replace(/^"(.*)"$/, "$1");
}
