// A synthetic, made-up dump in pg_dump's plain format, for the unit tests. It is shaped like the
// real one (the four schemas, the shared objects, the Studio's objects, a key-handling function,
// ACLs and a default ACL), and holds no real name, ref or value.
import { loadStudioList } from "../src/studio-list.mjs";

const OWNER = "postgres";

export function entry(name, type, schema, body, owner = OWNER) {
  return [
    "--",
    `-- Name: ${name}; Type: ${type}; Schema: ${schema}; Owner: ${owner}`,
    "--",
    "",
    body,
    "",
    "",
  ].join("\n");
}

function schemaEntry(s) {
  return entry(s, "SCHEMA", "-", `CREATE SCHEMA ${s};\n\n\nALTER SCHEMA ${s} OWNER TO ${OWNER};`);
}

export function tableEntry(s, t, cols = "id integer NOT NULL") {
  return entry(
    t,
    "TABLE",
    s,
    `CREATE TABLE ${s}.${t} (\n    ${cols}\n);\n\n\nALTER TABLE ${s}.${t} OWNER TO ${OWNER};`,
  );
}

export function functionEntry(
  s,
  name,
  namedArgs,
  types,
  returns = "jsonb",
  extra = "",
  body = "select null",
) {
  return entry(
    `${name}(${types})`,
    "FUNCTION",
    s,
    `CREATE FUNCTION ${s}.${name}(${namedArgs}) RETURNS ${returns}\n    LANGUAGE sql${extra}\n    AS $$ ${body} $$;\n\n\n` +
      `ALTER FUNCTION ${s}.${name}(${namedArgs}) OWNER TO ${OWNER};`,
  );
}

function rlsEntry(s, t) {
  return entry(t, "ROW SECURITY", s, `ALTER TABLE ${s}.${t} ENABLE ROW LEVEL SECURITY;`);
}

/** The tables the generator keeps from staff (src/policy.mjs); the generator wants them all. */
const KEPT_FROM_STAFF = [
  ["ops", "frame_keys"],
  ["analytics", "events"],
  ["ops", "leads"],
  ["accounts", "invoices"],
  ["accounts", "invoice_lines"],
  ["accounts", "invoice_counters"],
  ["accounts", "payments"],
  ["accounts", "price_book"],
  ["accounts", "cost_entries"],
  ["accounts", "fx_rates"],
  ["accounts", "credit_packs"],
  ["accounts", "subscriptions"],
  ["accounts", "subscription_items"],
  ["accounts", "invitations"],
];

const SECDEF = " STABLE SECURITY DEFINER\n    SET search_path TO ''";

/** @param {{ extra?: string[], replace?: [string, string][] }} [opts] */
export function fixtureDump(opts = {}) {
  const parts = [
    "--\n-- PostgreSQL database dump\n--\n\nSET statement_timeout = 0;\nSET check_function_bodies = false;\n\n",
    ...["accounts", "analytics", "brochures", "ops"].map(schemaEntry),
    // The shared functions (with the named arguments pg_dump writes in DDL and ACLs).
    functionEntry("accounts", "credits_balance", "org uuid", "uuid", "jsonb", SECDEF),
    functionEntry("accounts", "entitlements", "org uuid", "uuid", "jsonb", SECDEF),
    functionEntry(
      "accounts",
      "record_usage",
      "p_org uuid, p_actor text, p_feature text, p_credits numeric, p_provider text, p_provider_cost_usd numeric, p_ref text, p_details jsonb",
      "uuid, text, text, numeric, text, numeric, text, jsonb",
      "numeric",
      " SECURITY DEFINER\n    SET search_path TO ''",
      "select 0::numeric",
    ),
    functionEntry("accounts", "seats", "p_org uuid", "uuid", "jsonb", SECDEF),
    functionEntry(
      "accounts",
      "save_member",
      "p_org uuid, p_user uuid, p_role text, p_status text, p_by text",
      "uuid, uuid, text, text, text",
      "jsonb",
      " SECURITY DEFINER\n    SET search_path TO ''",
    ),
    functionEntry("accounts", "user_for_email", "p_email text", "text", "uuid", SECDEF),
    functionEntry("accounts", "org_for_brand", "p_brand text", "text", "uuid", SECDEF),
    functionEntry("accounts", "refuse_delete", "", "", "trigger", "", "select null"),
    // One of the Studio's functions, and a key-handling one that must stay out of the repo.
    functionEntry(
      "accounts",
      "studio_team_check",
      "p_org uuid, p_user uuid",
      "uuid, uuid",
      "boolean",
      SECDEF,
    ),
    functionEntry(
      "ops",
      "unwrap_key",
      "p_id uuid",
      "uuid",
      "text",
      SECDEF,
      "select decrypted_secret from vault.decrypted_secrets",
    ),
    ...KEPT_FROM_STAFF.map(([s, t]) => tableEntry(s, t)),
    tableEntry("accounts", "organisations", "id uuid NOT NULL,\n    name text NOT NULL"),
    tableEntry("accounts", "members", "org_id uuid NOT NULL,\n    user_id uuid NOT NULL"),
    tableEntry("accounts", "usage_ledger", "id bigint NOT NULL,\n    org_id uuid"),
    tableEntry("accounts", "cars", "brand_id text NOT NULL,\n    model_id text NOT NULL"),
    tableEntry("accounts", "studio_team_log", "id bigint NOT NULL,\n    note text"),
    entry(
      "studio_team_log_id_seq",
      "SEQUENCE",
      "accounts",
      "ALTER TABLE accounts.studio_team_log ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (\n    SEQUENCE NAME accounts.studio_team_log_id_seq\n    START WITH 1\n);",
    ),
    entry(
      "people",
      "VIEW",
      "accounts",
      "CREATE VIEW accounts.people AS\n SELECT members.org_id,\n    members.user_id\n   FROM accounts.members;\n\n\nALTER VIEW accounts.people OWNER TO postgres;",
    ),
    entry(
      "studio_people",
      "VIEW",
      "accounts",
      "CREATE VIEW accounts.studio_people AS\n SELECT people.user_id\n   FROM accounts.people;\n\n\nALTER VIEW accounts.studio_people OWNER TO postgres;",
    ),
    entry(
      "members members_pkey",
      "CONSTRAINT",
      "accounts",
      "ALTER TABLE ONLY accounts.members\n    ADD CONSTRAINT members_pkey PRIMARY KEY (org_id, user_id);",
    ),
    entry(
      "studio_team_log studio_team_log_pkey",
      "CONSTRAINT",
      "accounts",
      "ALTER TABLE ONLY accounts.studio_team_log\n    ADD CONSTRAINT studio_team_log_pkey PRIMARY KEY (id);",
    ),
    entry(
      "members_user_idx",
      "INDEX",
      "accounts",
      "CREATE INDEX members_user_idx ON accounts.members USING btree (user_id);",
    ),
    entry(
      "invoices invoices_refuse_delete",
      "TRIGGER",
      "accounts",
      "CREATE TRIGGER invoices_refuse_delete BEFORE DELETE ON accounts.invoices FOR EACH ROW EXECUTE FUNCTION accounts.refuse_delete();",
    ),
    ...[
      ...KEPT_FROM_STAFF,
      ["accounts", "organisations"],
      ["accounts", "members"],
      ["accounts", "usage_ledger"],
      ["accounts", "cars"],
      ["accounts", "studio_team_log"],
    ].map(([s, t]) => rlsEntry(s, t)),
    entry(
      "TABLE members",
      "COMMENT",
      "accounts",
      "COMMENT ON TABLE accounts.members IS 'Who belongs to which organisation.';",
    ),
    entry(
      "SCHEMA accounts",
      "ACL",
      "-",
      "GRANT USAGE ON SCHEMA accounts TO service_role;\nGRANT USAGE ON SCHEMA accounts TO studio_app;",
    ),
    entry(
      "FUNCTION entitlements(org uuid)",
      "ACL",
      "accounts",
      "REVOKE ALL ON FUNCTION accounts.entitlements(org uuid) FROM PUBLIC;\nGRANT ALL ON FUNCTION accounts.entitlements(org uuid) TO service_role;\nGRANT ALL ON FUNCTION accounts.entitlements(org uuid) TO studio_app;",
    ),
    entry(
      "FUNCTION seats(p_org uuid)",
      "ACL",
      "accounts",
      "REVOKE ALL ON FUNCTION accounts.seats(p_org uuid) FROM PUBLIC;\nGRANT ALL ON FUNCTION accounts.seats(p_org uuid) TO service_role;",
    ),
    entry(
      "TABLE members",
      "ACL",
      "accounts",
      "GRANT ALL ON TABLE accounts.members TO service_role;",
    ),
    entry(
      "TABLE studio_team_log",
      "ACL",
      "accounts",
      "GRANT ALL ON TABLE accounts.studio_team_log TO service_role;",
    ),
    entry(
      "DEFAULT PRIVILEGES FOR TABLES",
      "DEFAULT ACL",
      "accounts",
      "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA accounts GRANT ALL ON TABLES TO anon;",
    ),
    ...(opts.extra ?? []),
    "--\n-- PostgreSQL database dump complete\n--\n\n",
  ];
  let text = parts.join("");
  for (const [from, to] of opts.replace ?? []) {
    const i = text.indexOf(from);
    if (i < 0) throw new Error(`fixture has no ${from}`);
    text = text.slice(0, i) + to + text.slice(i + from.length);
  }
  return text;
}

export const studioList = () => loadStudioList();
