import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseBlocks } from "../src/drift.mjs";
import { generate } from "../src/generate.mjs";
import { entry, fixtureDump, studioList, tableEntry } from "./fixture.mjs";

const STUDIO_NAMES = [
  "studio_team_check",
  "studio_team_log",
  "studio_team_log_id_seq",
  "studio_people",
];

function baselineBlocks(sql) {
  return [...parseBlocks(sql).entries()];
}

describe("generate", () => {
  const { sql, report } = generate(fixtureDump(), studioList());

  it("strips the Studio's objects, with everything that hangs off them", () => {
    for (const key of [
      "function accounts.studio_team_check(uuid, uuid)",
      "table accounts.studio_team_log",
      "sequence accounts.studio_team_log_id_seq",
      "view accounts.studio_people",
      "constraint accounts.studio_team_log.studio_team_log_pkey",
      "rls accounts.studio_team_log",
    ]) {
      assert.ok(report.stripped.includes(key), `${key} was not stripped`);
    }
    for (const [key, block] of baselineBlocks(sql)) {
      for (const name of STUDIO_NAMES) {
        assert.ok(!new RegExp(`\\b${name}\\b`).test(block), `${key} mentions ${name}`);
      }
    }
    // The Studio's service-role grant is not carried over either.
    assert.ok(!sql.includes("ON TABLE accounts.studio_team_log TO service_role"));
  });

  it("leaves key-handling functions out, and revokes them only where they exist", () => {
    assert.deepEqual(report.keyHandling, ["function ops.unwrap_key(uuid)"]);
    assert.ok(!sql.includes("decrypted_secret"));
    assert.ok(sql.includes("if to_regprocedure('ops.unwrap_key(uuid)') is not null then"));
  });

  it("skips a Studio grant WITH GRANT OPTION, since no Studio grant is carried over", () => {
    const dump = fixtureDump({
      replace: [
        [
          "GRANT ALL ON TABLE accounts.studio_team_log TO service_role;",
          "GRANT ALL ON TABLE accounts.studio_team_log TO service_role WITH GRANT OPTION;",
        ],
      ],
    });
    const out = generate(dump, studioList()).sql;
    assert.ok(!out.includes("accounts.studio_team_log TO service_role"));
  });

  it("grants the service role a key-handling function only where the function exists", () => {
    const acl = entry(
      "FUNCTION unwrap_key(p_id uuid)",
      "ACL",
      "ops",
      "REVOKE ALL ON FUNCTION ops.unwrap_key(p_id uuid) FROM PUBLIC;\nGRANT ALL ON FUNCTION ops.unwrap_key(p_id uuid) TO service_role;",
    );
    const out = generate(fixtureDump({ extra: [acl] }), studioList()).sql;
    assert.match(
      out,
      /if to_regprocedure\('ops\.unwrap_key\(uuid\)'\) is not null then\n {4}execute 'GRANT ALL ON FUNCTION ops\.unwrap_key\(p_id uuid\) TO service_role;?';/,
    );
    assert.ok(!/^GRANT ALL ON FUNCTION ops\.unwrap_key/m.test(out), "an unguarded grant");
  });

  it("guards every object, and strips GRANT, REVOKE, default privileges, OWNER and comments", () => {
    const blocks = baselineBlocks(sql);
    const adopted = Object.values(report.adopted).reduce((a, b) => a + b, 0);
    assert.equal(blocks.length, adopted + report.staffRead.length);
    for (const [key, block] of blocks) {
      assert.match(
        block,
        /^-- baseline: .+\ndo \$baseline\$\nbegin\n {2}if .+ then\n {4}execute \$baseline_ddl\$\n/,
        key,
      );
      assert.ok(
        !/^\s*(GRANT|REVOKE|ALTER DEFAULT PRIVILEGES)\b/im.test(block),
        `${key} carries an ACL`,
      );
      assert.ok(!/OWNER TO/i.test(block), `${key} carries an owner`);
      assert.ok(!/COMMENT ON/i.test(block), `${key} carries a comment`);
    }
    assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS accounts.members"));
    assert.ok(sql.includes("if to_regprocedure('accounts.entitlements(uuid)') is null then"));
  });

  it("grants studio_app exactly the shared functions by name, before any revoke", () => {
    const grants = sql.match(/^grant .+ to studio_app;$/gm);
    assert.deepEqual(grants, [
      "grant usage on schema accounts to studio_app;",
      "grant execute on function accounts.entitlements(uuid) to studio_app;",
      "grant execute on function accounts.credits_balance(uuid) to studio_app;",
      "grant execute on function accounts.record_usage(uuid, text, text, numeric, text, numeric, text, jsonb) to studio_app;",
    ]);
    const lastGrant = sql.lastIndexOf("to studio_app;");
    const firstRevoke = sql.search(/^revoke /m);
    assert.ok(lastGrant < firstRevoke, "a revoke comes before a studio_app grant");
  });

  it("revokes EXECUTE from public, anon and authenticated on every adopted function", () => {
    for (const f of [
      "accounts.seats(uuid)",
      "accounts.refuse_delete()",
      "accounts.entitlements(uuid)",
    ]) {
      assert.ok(
        sql.includes(`revoke execute on function ${f} from public, anon, authenticated;`),
        f,
      );
    }
    assert.ok(!sql.includes("studio_team_check(uuid, uuid) from public"));
  });

  it("keeps the service role's own grants, and revokes default privileges per owner", () => {
    assert.ok(sql.includes("GRANT ALL ON TABLE accounts.members TO service_role;"));
    assert.ok(sql.includes("GRANT ALL ON FUNCTION accounts.seats(p_org uuid) TO service_role;"));
    assert.ok(
      sql.includes(
        "alter default privileges for role postgres in schema accounts, analytics, brochures, ops revoke all on tables from anon, authenticated;",
      ),
    );
  });

  it("writes a staff-read policy on every adopted table except the ones kept from staff", () => {
    assert.deepEqual(report.staffRead.sort(), [
      "accounts.cars",
      "accounts.members",
      "accounts.organisations",
    ]);
    assert.ok(report.noStaffRead.some((t) => t.startsWith("accounts.usage_ledger ")));
    assert.equal(report.noStaffRead.length, 15);
    assert.ok(
      sql.includes(
        "CREATE POLICY members_staff_read ON accounts.members FOR SELECT TO authenticated",
      ),
    );
    assert.ok(!sql.includes("invoices_staff_read"));
  });

  it("embeds the Studio list in the assert", () => {
    assert.ok(sql.includes("('accounts', 'studio_team_log', 'r')"));
    assert.ok(sql.includes("('accounts', 'studio_team_check', 'uuid, uuid')"));
    assert.ok(!/\{\{[A-Z_]+\}\}/.test(sql));
  });
});

describe("generate fails closed", () => {
  it("when an adopted object refers to a Studio object (the strip check)", () => {
    const extra = entry(
      "team_changes",
      "VIEW",
      "ops",
      "CREATE VIEW ops.team_changes AS\n SELECT studio_team_log.id\n   FROM accounts.studio_team_log;",
    );
    assert.throws(
      () => generate(fixtureDump({ extra: [extra] }), studioList()),
      /refers to the Studio's accounts\.studio_team_log/,
    );
  });

  it("when an adopted object refers to an object in schema studio", () => {
    const extra = entry(
      "fonts",
      "VIEW",
      "ops",
      "CREATE VIEW ops.fonts AS\n SELECT brand_fonts.id\n   FROM studio.brand_fonts;",
    );
    assert.throws(
      () => generate(fixtureDump({ extra: [extra] }), studioList()),
      /refers to studio\.brand_fonts/,
    );
  });

  it("on a grant WITH GRANT OPTION", () => {
    const dump = fixtureDump({
      replace: [
        [
          "GRANT ALL ON TABLE accounts.members TO service_role;",
          "GRANT ALL ON TABLE accounts.members TO service_role WITH GRANT OPTION;",
        ],
      ],
    });
    assert.throws(() => generate(dump, studioList()), /WITH GRANT OPTION/);
  });

  it("when an object is outside the four schemas", () => {
    assert.throws(
      () => generate(fixtureDump({ extra: [tableEntry("public", "stray")] }), studioList()),
      /outside the four adopted schemas/,
    );
  });

  it("when a shared object is missing", () => {
    const dump = fixtureDump({
      replace: [["CREATE TABLE accounts.cars", "CREATE TABLE accounts.cars_renamed"]],
    })
      .split("-- Name: cars; Type: TABLE")
      .join("-- Name: cars_renamed; Type: TABLE");
    assert.throws(() => generate(dump, studioList()), /shared table accounts\.cars is missing/);
  });

  it("on an entry type it has never seen", () => {
    const extra = entry("thing", "PUBLICATION", "-", "CREATE PUBLICATION thing;");
    assert.throws(
      () => generate(fixtureDump({ extra: [extra] }), studioList()),
      /unknown dump entry type "PUBLICATION"/,
    );
  });

  it("when the dump holds the guards' own tag", () => {
    const extra = functionEntryWithTag();
    assert.throws(() => generate(fixtureDump({ extra: [extra] }), studioList()), /\$baseline tag/);
  });
});

function functionEntryWithTag() {
  return entry(
    "tagged()",
    "FUNCTION",
    "ops",
    "CREATE FUNCTION ops.tagged() RETURNS text\n    LANGUAGE sql\n    AS $baseline$ select 1 $baseline$;",
  );
}
