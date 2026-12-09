// The drift check (ADR 0027 decision 2): a schema-only dump of the live project against the
// committed baseline migration. It compares, object by object:
//
//   - definitions (every statement, guarded exactly as the generator writes it, so its hash covers
//     the whole definition, prosecdef and proconfig included);
//   - prosecdef and proconfig, listed on their own as well;
//   - policy expressions;
//   - ACLs: the live ACLs, and the ACLs once the migration's own GRANT and REVOKE statements are
//     applied to them. Before A1 the difference is what A1 will change; after A1 it is empty;
//   - default privileges for anon and authenticated.
//
// It skips the AI Studio's listed objects and expects the new objects that the migrations listed
// in later-objects.json add (from 20261209120000 on; DB-2 predates the list). Those are all present
// once applied and all pending until then; a migration with some of its objects live and others
// missing fails as partly applied. Their definitions are not compared, only their presence, ACLs
// and policies, and a later change to a baseline object still shows as "definition differs". It
// reports any object in the four schemas that is on none of those lists, and lists every Studio
// object that anon or authenticated can reach.
//
// Its output is object names and hashes only. It reads two files and connects to nothing, so it
// never needs a credential, and it never runs in CI (Actions logs on a public repository are
// public).
import { createHash } from "node:crypto";
import { AclModel, parseAclStatement } from "./acl.mjs";
import { describe, parseDump, statements } from "./dump.mjs";
import { ddlOf, functionResolver, guarded, isKeyHandling, isStudioObject } from "./generate.mjs";
import { studioMatcher } from "./studio-list.mjs";

const EXPOSED = ["PUBLIC", "anon", "authenticated"];

/**
 * @param {string} dumpText
 * @param {string} migrationSql
 * @param {import("./studio-list.mjs").StudioList} list
 * @param {import("./later-objects.mjs").LaterMigration[]} [later] the objects later migrations add
 *   (later-objects.json)
 */
export function drift(dumpText, migrationSql, list, later = []) {
  const laterSet = new Set(later.flatMap((m) => m.objects));
  const studio = studioMatcher(list);
  const { entries } = parseDump(dumpText);
  const described = entries.map((e) => ({ e, d: describe(e) }));
  const functionDescs = described.filter(({ d }) => d.kind === "function").map(({ d }) => d);
  const resolve = functionResolver(functionDescs);

  // --- the live side, as the generator would write it ------------------------------------------
  const live = new Map();
  const livePolicies = new Map();
  const liveFunctions = new Map();
  const leftOut = [];
  const model = new AclModel();
  const studioKeys = new Set();
  for (const { e, d } of described) {
    if (["comment", "acl", "default-acl"].includes(d.kind)) continue;
    const aclKey = aclKeyOf(d);
    if (isStudioObject(d, studio)) {
      if (aclKey) {
        model.add(aclKey, d.kind === "function" ? "function" : "relation");
        studioKeys.add(aclKey);
      }
      continue;
    }
    const ddl = ddlOf(e, d);
    if (aclKey) model.add(aclKey, d.kind === "function" ? "function" : "relation");
    if (d.kind === "function") {
      if (isKeyHandling(ddl)) {
        leftOut.push(d.key);
        continue;
      }
      liveFunctions.set(d.key, functionTraits(ddl));
    }
    if (d.kind === "policy") {
      livePolicies.set(d.key, normaliseSql(ddl));
      continue;
    }
    live.set(d.key, hash(guarded(d, ddl)));
  }

  // Schema ACLs and the live default privileges.
  for (const s of ["accounts", "analytics", "brochures", "ops"]) model.add(`schema ${s}`, "schema");
  const liveDefaults = [];
  for (const { e, d } of described) {
    if (d.kind === "acl") {
      for (const stmt of statements(e.body)) {
        const parsed = parseAclStatement(stmt, resolve);
        if (parsed) model.apply(parsed);
      }
    }
    if (d.kind === "default-acl") {
      for (const stmt of statements(e.body)) {
        const m = /GRANT .+ ON (\w+) TO (.+);$/i.exec(stmt.replace(/\s+/g, " "));
        if (!m) continue;
        for (const g of m[2].split(",").map((x) => x.trim())) {
          if (EXPOSED.includes(g) || /^public$/i.test(g)) {
            liveDefaults.push(`${e.schema} ${m[1].toLowerCase()} for ${g}`);
          }
        }
      }
    }
  }

  // --- the migration side -------------------------------------------------------------------------
  const migration = parseBlocks(migrationSql);
  const committed = new Map();
  const committedPolicies = new Map();
  const committedFunctions = new Map();
  for (const [key, block] of migration) {
    if (key.startsWith("policy ")) {
      committedPolicies.set(key, normaliseSql(innerDdl(block)));
      continue;
    }
    committed.set(key, hash(block));
    if (key.startsWith("function ")) committedFunctions.set(key, functionTraits(innerDdl(block)));
  }

  // --- compare ----------------------------------------------------------------------------------
  const unexpected = [];
  const pending = [];
  const addedLater = [];

  for (const [key, h] of live) {
    if (!committed.has(key) && laterSet.has(key)) addedLater.push(`${key} ${short(h)}`);
    else if (!committed.has(key))
      unexpected.push(`on neither list (live only): ${key} ${short(h)}`);
    else if (committed.get(key) !== h) {
      unexpected.push(
        `definition differs: ${key} live ${short(h)} baseline ${short(committed.get(key))}`,
      );
    }
  }
  for (const [key, h] of committed) {
    if (!live.has(key)) unexpected.push(`missing on the live side: ${key} ${short(h)}`);
  }
  // A later migration applies whole or not at all: some of its objects live and others missing
  // (a table with its RLS gone, say) is drift, not "not applied yet".
  for (const m of later) {
    const applied = m.objects.some((key) => live.has(key));
    for (const key of m.objects) {
      if (committed.has(key)) unexpected.push(`on both the baseline and the later list: ${key}`);
      else if (live.has(key)) continue;
      else if (applied)
        unexpected.push(`partly applied, missing on the live side: ${key} (${m.migration})`);
      else pending.push(`added by a later migration, not applied yet: ${key} (${m.migration})`);
    }
  }

  const traitDiffs = { prosecdef: [], proconfig: [] };
  for (const [key, t] of liveFunctions) {
    const c = committedFunctions.get(key);
    if (!c) continue;
    if (c.prosecdef !== t.prosecdef) traitDiffs.prosecdef.push(key);
    if (c.proconfig !== t.proconfig) traitDiffs.proconfig.push(key);
  }
  for (const key of [...traitDiffs.prosecdef, ...traitDiffs.proconfig]) {
    unexpected.push(`prosecdef/proconfig differs: ${key}`);
  }

  for (const [key, text] of committedPolicies) {
    if (!livePolicies.has(key)) pending.push(`policy added by A1: ${key} ${short(hash(text))}`);
    else if (livePolicies.get(key) !== text) unexpected.push(`policy expression differs: ${key}`);
  }
  for (const key of livePolicies.keys()) {
    if (!committedPolicies.has(key)) unexpected.push(`policy not in the baseline: ${key}`);
  }

  // ACLs: apply the migration's own statements to the live model.
  const expected = model.clone();
  for (const stmt of migrationAclStatements(migrationSql)) {
    const parsed = parseAclStatement(stmt, resolve);
    if (parsed) expected.apply(parsed);
  }
  for (const key of model.objects.keys()) {
    if (studioKeys.has(key)) continue;
    const before = model.describe(key);
    const after = expected.describe(key);
    if (before !== after)
      pending.push(`ACL changed by A1: ${key} ${short(hash(before))} -> ${short(hash(after))}`);
    for (const g of EXPOSED) {
      if (after.split(";").some((part) => part.startsWith(`${g}=`))) {
        unexpected.push(`still usable by ${g} after A1: ${key}`);
      }
    }
    const studioApp = after.split(";").find((part) => part.startsWith("studio_app="));
    if (studioApp && !isSharedGrant(key, list)) {
      unexpected.push(`studio_app holds a privilege outside the shared contract: ${key}`);
    }
  }
  for (const d of liveDefaults) pending.push(`default privilege revoked by A1: ${d}`);

  // The Studio's objects anon or authenticated can reach (A1 leaves them; the owner checks them).
  const studioReachable = [...studioKeys]
    .filter((key) =>
      EXPOSED.some((g) =>
        model
          .describe(key)
          .split(";")
          .some((p) => p.startsWith(`${g}=`)),
      ),
    )
    .sort();

  return {
    pass: unexpected.length === 0,
    counts: { live: live.size, baseline: committed.size, policies: committedPolicies.size },
    definitionsHash: short(hash([...live.entries()].sort().join("\n"))),
    unexpected,
    pending,
    addedLater,
    leftOut,
    studioReachable,
    traitDiffs,
  };
}

/** The `-- baseline: <key>` blocks of a migration, keyed. */
export function parseBlocks(sql) {
  const blocks = new Map();
  const lines = sql.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const m = /^-- baseline: (.+)$/.exec(lines[i]);
    if (!m) continue;
    const start = i;
    while (i < lines.length && lines[i] !== "$baseline$;") i += 1;
    if (blocks.has(m[1])) throw new Error(`duplicate block ${m[1]}`);
    blocks.set(m[1], lines.slice(start, i + 1).join("\n"));
  }
  return blocks;
}

function innerDdl(block) {
  const m = /execute \$baseline_ddl\$\n([\s\S]*)\n\$baseline_ddl\$;/.exec(block);
  if (!m) throw new Error("unreadable block");
  return m[1];
}

/** The migration's GRANT and REVOKE statements outside the guarded blocks. */
function migrationAclStatements(sql) {
  const out = [];
  for (const line of sql.replace(/\r\n/g, "\n").split("\n")) {
    if (/^(grant|revoke) /i.test(line.trim())) out.push(line.trim());
    // A guarded revoke (a key-handling function that exists only on the live project).
    const inner = /^\s*execute '((?:revoke|grant) .+;)';$/i.exec(line);
    if (inner) out.push(inner[1].replace(/''/g, "'"));
  }
  return out;
}

function aclKeyOf(d) {
  if (d.kind === "function") return `function ${d.schema}.${d.name}(${d.args})`;
  if (["table", "view", "matview", "sequence"].includes(d.kind))
    return `relation ${d.schema}.${d.name}`;
  return null;
}

function isSharedGrant(key, list) {
  if (key.startsWith("schema ")) return list.shared.schemaUsage.includes(key.slice(7));
  return list.shared.functions.some(
    (f) => f.studioAppExecute && key === `function ${f.schema}.${f.name}(${f.args})`,
  );
}

function functionTraits(ddl) {
  const header = ddl.split(/\n\s*AS \$/)[0];
  return {
    prosecdef: /\bSECURITY DEFINER\b/.test(header),
    proconfig: (header.match(/^\s*SET .+$/gm) ?? []).map((s) => s.trim()).join("|"),
  };
}

function normaliseSql(sql) {
  return sql.replace(/\s+/g, " ").trim().toLowerCase();
}

function hash(text) {
  return createHash("sha256").update(text).digest("hex");
}

function short(h) {
  return h.slice(0, 12);
}
