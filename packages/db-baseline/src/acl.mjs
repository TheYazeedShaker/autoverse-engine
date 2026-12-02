// A small model of object privileges, read from GRANT and REVOKE statements. The drift check uses
// it to say what A1 changes (the live ACLs with A1's statements applied) without a database.

const ALL = {
  function: ["EXECUTE"],
  table: ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER", "MAINTAIN"],
  sequence: ["USAGE", "SELECT", "UPDATE"],
  schema: ["USAGE", "CREATE"],
};

const STATEMENT =
  /^(GRANT|REVOKE)\s+(.+?)\s+ON\s+(SCHEMA|TABLE|SEQUENCE|FUNCTION)\s+(.+?)\s+(TO|FROM)\s+(.+?);$/is;

/**
 * Parse one GRANT or REVOKE statement. Returns null for anything else.
 * @param {string} stmt
 * @param {(target: string) => string} resolveFunction maps "schema.f(named args)" to a function key
 */
export function parseAclStatement(stmt, resolveFunction) {
  const m = STATEMENT.exec(stmt.trim().replace(/\s+/g, " "));
  if (!m) return null;
  const [, verb, privs, onKind, target, , grantees] = m;
  const kind = onKind.toLowerCase();
  const all = ALL[kind];
  const privileges = /^ALL( PRIVILEGES)?$/i.test(privs)
    ? all
    : privs.split(",").map((p) => p.trim().toUpperCase());
  const objectKey =
    kind === "function"
      ? resolveFunction(target)
      : kind === "schema"
        ? `schema ${target}`
        : `relation ${target}`;
  return {
    grant: verb.toUpperCase() === "GRANT",
    kind,
    objectKey,
    privileges,
    grantees: grantees.split(",").map((g) => normaliseGrantee(g.trim())),
  };
}

function normaliseGrantee(g) {
  return /^public$/i.test(g) ? "PUBLIC" : g.replace(/^"(.*)"$/, "$1");
}

/** Privileges per object per grantee. Functions start with PUBLIC EXECUTE, as Postgres does. */
export class AclModel {
  constructor() {
    /** @type {Map<string, Map<string, Set<string>>>} */
    this.objects = new Map();
  }

  /** Register an object with its default privileges. */
  add(objectKey, kind) {
    if (this.objects.has(objectKey)) return;
    const acl = new Map();
    if (kind === "function") acl.set("PUBLIC", new Set(["EXECUTE"]));
    this.objects.set(objectKey, acl);
  }

  apply(parsed) {
    const acl = this.objects.get(parsed.objectKey);
    if (!acl) return false; // an object outside the model (the Studio's, or not adopted)
    for (const grantee of parsed.grantees) {
      const set = acl.get(grantee) ?? new Set();
      for (const p of parsed.privileges) {
        if (parsed.grant) set.add(p);
        else set.delete(p);
      }
      if (set.size) acl.set(grantee, set);
      else acl.delete(grantee);
    }
    return true;
  }

  /** A stable text form of one object's ACL, for comparison and hashing. */
  describe(objectKey) {
    const acl = this.objects.get(objectKey) ?? new Map();
    return [...acl.entries()]
      .map(([g, s]) => `${g}=${[...s].sort().join(",")}`)
      .sort()
      .join(";");
  }

  clone() {
    const copy = new AclModel();
    for (const [k, acl] of this.objects) {
      copy.objects.set(k, new Map([...acl].map(([g, s]) => [g, new Set(s)])));
    }
    return copy;
  }
}
