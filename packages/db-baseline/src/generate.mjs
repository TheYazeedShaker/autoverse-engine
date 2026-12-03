// The DB-1 baseline generator (ADR 0027 decision 2; docs/merge-map/data.md §3).
//
// Input: a schema-only pg_dump of accounts, analytics, brochures and ops, the Studio's closed list
// and the hand-written rules template. Output: the baseline migration. Nothing else is read.
//
// What it does to the dump:
//   - strips every GRANT, REVOKE, ALTER DEFAULT PRIVILEGES, OWNER and COMMENT statement, so no
//     live ACL is re-applied and no free text reaches the repo;
//   - strips the AI Studio's objects by the closed list, with everything that hangs off them, and
//     fails if one is left or if an adopted object still refers to one;
//   - leaves key-handling functions out (they stay as they are on the live project);
//   - guards every statement, so on the live project each one is a no-op:
//       schemas, tables and indexes use IF NOT EXISTS; every object sits in a `do` block that
//       checks the catalogue first, so an existing one is never touched (and never locked);
//       functions and views are created only when absent: no CREATE OR REPLACE at all.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseAclStatement } from "./acl.mjs";
import { ADOPTED_SCHEMAS, describe, literal, parseDump, quoteIdent, statements } from "./dump.mjs";
import { NO_STAFF_READ, staffReadPolicyName, staffReadPolicySql } from "./policy.mjs";
import { functionKey, normaliseArgs, relationKey, studioMatcher } from "./studio-list.mjs";

export const TEMPLATE_PATH = fileURLToPath(new URL("../templates/baseline.sql", import.meta.url));

/** The tags the generator wraps statements in. The dump must never contain them. */
const OUTER = "$baseline$";
const INNER = "$baseline_ddl$";

/** A function that handles keys stays out of the repo (ADR 0027 decision 2). */
const KEY_HANDLING =
  /\b(vault|pgsodium)\s*\.|\bpgp_(sym|pub)_(en|de)crypt|\b(en|de)crypt\s*\(|\bcrypt\s*\(|\bframe_keys\b|\bwrapped_key\b/i;

const RELKIND = { table: "r", view: "v", sequence: "S", matview: "m" };

/**
 * @param {string} dumpText
 * @param {import("./studio-list.mjs").StudioList} list
 * @param {{ template?: string }} [opts]
 */
export function generate(dumpText, list, opts = {}) {
  const template = opts.template ?? readFileSync(TEMPLATE_PATH, "utf8");
  if (dumpText.includes("$baseline")) {
    throw new Error("the dump contains a $baseline tag, which the generator's guards use");
  }
  const { entries } = parseDump(dumpText);
  const studio = studioMatcher(list);
  const errors = [];

  const described = entries.map((e) => ({ e, d: describe(e) }));
  for (const { e, d } of described) {
    const schema = d.kind === "schema" ? d.name : e.schema;
    if (schema !== "-" && !ADOPTED_SCHEMAS.includes(schema)) {
      errors.push(`${d.key}: outside the four adopted schemas`);
    }
  }

  const isStudio = ({ d }) => isStudioObject(d, studio);

  const functions = described.filter(({ d }) => d.kind === "function");
  const resolveFunction = functionResolver(functions.map(({ d }) => d));

  // --- the baseline objects ---------------------------------------------------------------------
  const blocks = [];
  const report = {
    adopted: {},
    stripped: [],
    keyHandling: [],
    studioMissing: [],
    noStaffRead: [],
    staffRead: [],
    owners: new Set(),
  };
  const emitted = [];
  const dumpPolicies = [];
  const adoptedFunctions = [];
  const adoptedTables = [];
  const studioPresent = new Set();

  for (const item of described) {
    const { e, d } = item;
    if (["comment", "acl", "default-acl"].includes(d.kind)) continue;
    if (isStudio(item)) {
      report.stripped.push(d.key);
      if (["function", "table", "view", "sequence", "matview"].includes(d.kind)) {
        studioPresent.add(
          d.kind === "function"
            ? functionKey({ schema: d.schema, name: d.name, args: d.args })
            : relationKey(d.schema, d.name, d.kind),
        );
      }
      continue;
    }
    // Owners of the adopted objects only: a Studio role's default privileges are the Studio's.
    if (e.owner && (e.schema !== "-" || d.kind === "schema")) report.owners.add(e.owner);
    const ddl = ddlOf(e, d);
    if (d.kind === "policy") {
      // Only a dump taken after A1 has policies. Ones A1 itself generates are not repeated.
      dumpPolicies.push({ d, ddl });
      continue;
    }
    if (d.kind === "function" && KEY_HANDLING.test(ddl)) {
      report.keyHandling.push(d.key);
      adoptedFunctions.push({ ...d, present: false });
      continue;
    }
    if (d.kind === "function") adoptedFunctions.push({ ...d, present: true });
    if (d.kind === "table") adoptedTables.push(d);
    report.adopted[d.kind] = (report.adopted[d.kind] ?? 0) + 1;
    emitted.push({ d, ddl });
    blocks.push(guarded(d, ddl));
  }

  // Every listed object in the four schemas should have been in the dump. One that isn't is
  // reported (H3 check 12 expects them all), never guessed at.
  for (const f of list.functions) {
    if (!ADOPTED_SCHEMAS.includes(f.schema)) continue;
    if (!studioPresent.has(functionKey(f))) report.studioMissing.push(functionKey(f));
  }
  for (const r of list.relations) {
    if (!ADOPTED_SCHEMAS.includes(r.schema)) continue;
    const key = relationKey(r.schema, r.name, r.kind);
    if (!studioPresent.has(key)) report.studioMissing.push(key);
  }

  // --- the strip check: no Studio object is left, and nothing adopted refers to one -------------
  const studioNames = [
    ...list.functions.map((f) => ({ schema: f.schema, name: f.name })),
    ...list.relations.map((r) => ({ schema: r.schema, name: r.name })),
  ].filter((o) => ADOPTED_SCHEMAS.includes(o.schema));
  // Objects in schema studio, by their qualified name. String literals such as a 'studio.*'
  // feature key are not references, so the bare word "studio" is not enough.
  const studioSchemaNames = Object.entries(list.studioSchemaObjects ?? {})
    .filter(([k, v]) => k !== "about" && Array.isArray(v))
    .flatMap(([, v]) => v);
  for (const { d, ddl } of emitted) {
    if (isStudio({ d })) errors.push(`strip check: ${d.key} is the Studio's and was left in`);
    for (const name of studioSchemaNames) {
      const qualified = new RegExp(`\\bstudio\\."?${escapeRegExp(name)}"?([^A-Za-z0-9_]|$)`);
      if (qualified.test(ddl)) errors.push(`strip check: ${d.key} refers to studio.${name}`);
    }
    for (const o of studioNames) {
      const word = new RegExp(`(^|[^A-Za-z0-9_])${escapeRegExp(o.name)}([^A-Za-z0-9_]|$)`);
      if (word.test(ddl)) {
        errors.push(`strip check: ${d.key} refers to the Studio's ${o.schema}.${o.name}`);
      }
    }
  }

  // --- the shared objects must exist, or the grants by name would fail --------------------------
  const presentFunctions = new Set(adoptedFunctions.map((f) => functionKey(f)));
  const presentRelations = new Set(
    emitted
      .filter(({ d }) => RELKIND[d.kind])
      .map(({ d }) => relationKey(d.schema, d.name, d.kind)),
  );
  for (const f of list.shared.functions) {
    if (!presentFunctions.has(functionKey(f))) errors.push(`shared ${functionKey(f)} is missing`);
  }
  for (const r of list.shared.relations) {
    const key = relationKey(r.schema, r.name, r.kind);
    if (!presentRelations.has(key)) errors.push(`shared ${key} is missing`);
  }

  // --- ACLs: the service role's explicit grants, kept exactly ----------------------------------
  const serviceRoleGrants = [];
  const keyHandlingKeys = new Set(
    adoptedFunctions.filter((f) => !f.present).map((f) => functionKey(f)),
  );
  for (const { e, d } of described) {
    if (d.kind !== "acl") continue;
    for (const stmt of statements(e.body)) {
      const parsed = parseAclStatement(stmt, resolveFunction);
      if (!parsed) {
        errors.push(`unreadable ACL statement in ${d.key}`);
        continue;
      }
      // The Studio's own grants are never carried over, whatever their shape.
      if (aclTargetIsStudio(parsed, list, studio)) continue;
      if (/WITH GRANT OPTION/i.test(stmt)) {
        errors.push(`${d.key}: a grant WITH GRANT OPTION, which is not carried over silently`);
        continue;
      }
      if (!parsed.grant || !parsed.grantees.includes("service_role")) continue;
      if (parsed.grantees.length !== 1) {
        errors.push(`${d.key}: a grant to more than one role at once`);
        continue;
      }
      if (parsed.kind === "function" && keyHandlingKeys.has(parsed.objectKey)) {
        // A key-handling function exists only on the live project: grant there, skip elsewhere.
        const target = parsed.objectKey.slice("function ".length);
        serviceRoleGrants.push(onlyWhereFunctionExists(target, stmt.trim()));
        continue;
      }
      serviceRoleGrants.push(stmt.trim());
    }
  }

  if (errors.length) {
    const err = new Error(`baseline generation failed:\n  - ${errors.join("\n  - ")}`);
    err.errors = errors;
    throw err;
  }

  // --- the rules ---------------------------------------------------------------------------------
  const studioAppGrants = [
    ...list.shared.schemaUsage.map((s) => `grant usage on schema ${quoteIdent(s)} to studio_app;`),
    ...list.shared.functions
      .filter((f) => f.studioAppExecute)
      .map((f) => `grant execute on function ${qualifiedFunction(f)} to studio_app;`),
  ];

  const revokes = adoptedFunctions.map((f) => {
    const stmt = `revoke execute on function ${qualifiedFunction(f)} from public, anon, authenticated;`;
    if (f.present) return stmt;
    // A key-handling function exists only on the live project: revoke there, skip elsewhere.
    return [
      "do $revoke$",
      "begin",
      `  if to_regprocedure(${literal(qualifiedFunction(f))}) is not null then`,
      `    execute ${literal(stmt)};`,
      "  end if;",
      "end",
      "$revoke$;",
    ].join("\n");
  });

  const owners = [...report.owners].sort();
  const schemaList = ADOPTED_SCHEMAS.map(quoteIdent).join(", ");
  const defaultPrivilegeRevokes = owners.flatMap((owner) =>
    ["tables", "sequences", "functions"].map(
      (what) =>
        `alter default privileges for role ${quoteIdent(owner)} in schema ${schemaList} ` +
        `revoke all on ${what} from anon, authenticated;`,
    ),
  );

  const policyBlocks = [];
  for (const t of adoptedTables) {
    const qualified = `${t.schema}.${t.name}`;
    if (NO_STAFF_READ.has(qualified)) {
      report.noStaffRead.push(`${qualified} (${NO_STAFF_READ.get(qualified)})`);
      continue;
    }
    const policy = {
      kind: "policy",
      key: `policy ${t.schema}.${t.name}.${staffReadPolicyName(t.name)}`,
      schema: t.schema,
      name: staffReadPolicyName(t.name),
      table: t.name,
    };
    policyBlocks.push(guarded(policy, staffReadPolicySql(t.schema, t.name, quoteIdent)));
    report.staffRead.push(qualified);
  }
  const generatedPolicies = new Set(policyBlocks.map((b) => b.split("\n", 1)[0]));
  for (const { d, ddl } of dumpPolicies) {
    if (generatedPolicies.has(`-- baseline: ${d.key}`)) continue;
    emitted.push({ d, ddl });
    blocks.push(guarded(d, ddl));
  }
  for (const excluded of NO_STAFF_READ.keys()) {
    if (!adoptedTables.some((t) => `${t.schema}.${t.name}` === excluded)) {
      throw new Error(`policy exclusion ${excluded} is not an adopted table`);
    }
  }

  const studioRelationValues = list.relations
    .filter((r) => ADOPTED_SCHEMAS.includes(r.schema))
    .map((r) => `      (${literal(r.schema)}, ${literal(r.name)}, ${literal(RELKIND[r.kind])})`)
    .join(",\n");
  const studioFunctionValues = list.functions
    .filter((f) => ADOPTED_SCHEMAS.includes(f.schema))
    .map(
      (f) => `      (${literal(f.schema)}, ${literal(f.name)}, ${literal(normaliseArgs(f.args))})`,
    )
    .join(",\n");

  const fill = {
    DUMP_SHA256: createHash("sha256").update(dumpText).digest("hex"),
    BASELINE_OBJECTS: blocks.join("\n\n"),
    STUDIO_APP_GRANTS: studioAppGrants.join("\n"),
    SERVICE_ROLE_GRANTS: serviceRoleGrants.join("\n"),
    FUNCTION_REVOKES: revokes.join("\n"),
    DEFAULT_PRIVILEGE_REVOKES: defaultPrivilegeRevokes.join("\n"),
    STAFF_READ_POLICIES: policyBlocks.join("\n\n"),
    STUDIO_RELATIONS: studioRelationValues,
    STUDIO_FUNCTIONS: studioFunctionValues,
  };
  let sql = template;
  for (const [name, value] of Object.entries(fill)) {
    const marker = `{{${name}}}`;
    if (!sql.includes(marker)) throw new Error(`template has no ${marker}`);
    // split/join, never String.replace: the values hold `$$` and `$&`-like text.
    sql = sql.split(marker).join(value);
  }
  if (/\{\{[A-Z_0-9]+\}\}/.test(sql)) throw new Error("template has an unfilled placeholder");

  return {
    sql,
    report: {
      ...report,
      owners,
      serviceRoleGrants: serviceRoleGrants.length,
      revokes: adoptedFunctions.map((f) => functionKey(f)),
      studioAppGrants,
      defaultPrivilegeRevokes: defaultPrivilegeRevokes.length,
    },
  };
}

/** Is this described dump entry one of the Studio's objects, or does it hang off one? */
export function isStudioObject(d, studio) {
  switch (d.kind) {
    case "function":
      return studio.isFunction(d.schema, d.name, d.args);
    case "table":
    case "view":
    case "matview":
      return studio.isRelation(d.schema, d.name, d.kind);
    case "sequence":
      return (
        studio.isRelation(d.schema, d.name, "sequence") ||
        (d.table !== undefined && studio.ownsTable(d.schema, d.table))
      );
    case "index":
    case "constraint":
    case "trigger":
    case "rls":
    case "policy":
      return studio.ownsTable(d.schema, d.table);
    default:
      return false;
  }
}

/** Does this function's DDL handle keys? Those stay out of the repo. */
export function isKeyHandling(ddl) {
  return KEY_HANDLING.test(ddl);
}

/** The entry's DDL without its OWNER statement. */
export function ddlOf(e, d) {
  const stmts = statements(e.body).filter((s) => !isOwnerStatement(s));
  if (stmts.length !== 1) {
    throw new Error(`${d.key}: expected one statement besides OWNER, found ${stmts.length}`);
  }
  return stmts[0];
}

function isOwnerStatement(stmt) {
  return /^ALTER (TABLE|VIEW|MATERIALIZED VIEW|FUNCTION|PROCEDURE|AGGREGATE|SEQUENCE|SCHEMA|TYPE|DOMAIN) .+ OWNER TO \S+;$/.test(
    stmt.trim(),
  );
}

/**
 * One object, guarded so that it runs only where the object is absent. The marker line and the
 * block shape are what the drift check reads back.
 */
export function guarded(d, ddl) {
  if (ddl.includes(INNER) || ddl.includes(OUTER)) throw new Error(`${d.key}: tag collision`);
  const q = (name) => `${quoteIdent(d.schema)}.${quoteIdent(name)}`;
  let condition;
  let body = ddl;
  switch (d.kind) {
    case "schema":
      condition = `not exists (select 1 from pg_catalog.pg_namespace where nspname = ${literal(d.name)})`;
      body = replaceOnce(ddl, /^CREATE SCHEMA /, "CREATE SCHEMA IF NOT EXISTS ", d);
      break;
    case "function":
      condition = `to_regprocedure(${literal(`${q(d.name)}(${d.args})`)}) is null`;
      expect(ddl, /^CREATE FUNCTION /, d);
      break;
    case "table":
      condition = `to_regclass(${literal(q(d.name))}) is null`;
      body = replaceOnce(ddl, /^CREATE (UNLOGGED )?TABLE /, "CREATE $1TABLE IF NOT EXISTS ", d);
      break;
    case "view":
    case "matview":
      condition = `to_regclass(${literal(q(d.name))}) is null`;
      expect(ddl, /^CREATE (MATERIALIZED )?VIEW /, d);
      break;
    case "sequence":
      condition = `to_regclass(${literal(q(d.name))}) is null`;
      if (/^CREATE SEQUENCE /.test(ddl)) {
        body = replaceOnce(ddl, /^CREATE SEQUENCE /, "CREATE SEQUENCE IF NOT EXISTS ", d);
      } else {
        expect(
          ddl,
          /^ALTER TABLE .+ ALTER COLUMN .+ ADD GENERATED (ALWAYS|BY DEFAULT) AS IDENTITY/s,
          d,
        );
      }
      break;
    case "type":
      condition = `to_regtype(${literal(q(d.name))}) is null`;
      expect(ddl, /^CREATE (TYPE|DOMAIN) /, d);
      break;
    case "index":
      condition = `to_regclass(${literal(q(d.name))}) is null`;
      body = replaceOnce(ddl, /^CREATE (UNIQUE )?INDEX /, "CREATE $1INDEX IF NOT EXISTS ", d);
      break;
    case "constraint":
      condition =
        `not exists (select 1 from pg_catalog.pg_constraint ` +
        `where conname = ${literal(d.name)} and conrelid = ${literal(q(d.table))}::regclass)`;
      expect(ddl, /^ALTER TABLE (ONLY )?\S+\s+ADD CONSTRAINT /, d);
      break;
    case "trigger":
      condition =
        `not exists (select 1 from pg_catalog.pg_trigger ` +
        `where tgname = ${literal(d.name)} and tgrelid = ${literal(q(d.table))}::regclass)`;
      expect(ddl, /^CREATE (CONSTRAINT )?TRIGGER /, d);
      break;
    case "rls":
      condition =
        `not (select c.relrowsecurity from pg_catalog.pg_class c ` +
        `where c.oid = ${literal(q(d.table))}::regclass)`;
      expect(ddl, /^ALTER TABLE \S+ ENABLE ROW LEVEL SECURITY;$/, d);
      break;
    case "policy":
      condition =
        `not exists (select 1 from pg_catalog.pg_policies where schemaname = ${literal(d.schema)} ` +
        `and tablename = ${literal(d.table)} and policyname = ${literal(d.name)})`;
      expect(ddl, /^CREATE POLICY /, d);
      break;
    default:
      throw new Error(`${d.key}: no guard for kind ${d.kind}`);
  }
  return [
    `-- baseline: ${d.key}`,
    `do ${OUTER}`,
    "begin",
    `  if ${condition} then`,
    `    execute ${INNER}`,
    body,
    `${INNER};`,
    "  end if;",
    "end",
    `${OUTER};`,
  ].join("\n");
}

function expect(ddl, re, d) {
  if (!re.test(ddl)) throw new Error(`${d.key}: unexpected statement shape`);
}

function replaceOnce(ddl, re, replacement, d) {
  const m = re.exec(ddl);
  if (!m) throw new Error(`${d.key}: unexpected statement shape`);
  const filled = replacement.split("$1").join(m[1] ?? "");
  return filled + ddl.slice(m[0].length);
}

/** One ACL statement, run only where the function exists. */
function onlyWhereFunctionExists(target, stmt) {
  return [
    "do $grant$",
    "begin",
    `  if to_regprocedure(${literal(target)}) is not null then`,
    `    execute ${literal(stmt)};`,
    "  end if;",
    "end",
    "$grant$;",
  ].join("\n");
}

function qualifiedFunction(f) {
  return `${quoteIdent(f.schema)}.${quoteIdent(f.name)}(${normaliseArgs(f.args)})`;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Map an ACL target ("schema.f(named args)") to the function's key ("function schema.f(types)").
 * pg_dump's ACL lines name parameters; its FUNCTION headers give the bare types. They are matched
 * on schema, name and argument count, and an ambiguous overload fails rather than guesses.
 */
export function functionResolver(functionDescs) {
  return (target) => {
    const m = /^(.+?)\.(.+?)\((.*)\)$/s.exec(target.trim());
    if (!m) throw new Error(`unreadable function target ${target}`);
    const [, schemaRaw, nameRaw, argsRaw] = m;
    const schema = schemaRaw.replace(/^"(.*)"$/, "$1");
    const name = nameRaw.replace(/^"(.*)"$/, "$1");
    const count = argsRaw.trim() === "" ? 0 : splitArgs(argsRaw).length;
    const candidates = functionDescs.filter(
      (f) =>
        f.schema === schema &&
        f.name === name &&
        (f.args.trim() === "" ? 0 : splitArgs(f.args).length) === count,
    );
    if (candidates.length === 1) return functionKey(candidates[0]);
    const exact = candidates.find((f) => normaliseArgs(f.args) === normaliseArgs(argsRaw));
    if (exact) return functionKey(exact);
    if (candidates.length === 0) return `function ${schema}.${name}(?${count})`;
    throw new Error(`ambiguous function target ${target}`);
  };
}

function splitArgs(args) {
  return args
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean);
}

function aclTargetIsStudio(parsed, list, studio) {
  if (parsed.kind === "schema") return list.studioSchemas.includes(parsed.objectKey.slice(7));
  if (parsed.kind === "function") {
    const m = /^function (.+?)\.(.+?)\((.*)\)$/.exec(parsed.objectKey);
    return m ? studio.isFunction(m[1], m[2], m[3]) : false;
  }
  const [schema, name] = parsed.objectKey.slice("relation ".length).split(".");
  const kinds = parsed.kind === "sequence" ? ["sequence"] : ["table", "view", "matview"];
  return kinds.some((k) => studio.isRelation(schema, name, k));
}
