import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { drift, parseBlocks } from "../src/drift.mjs";
import { generate } from "../src/generate.mjs";
import { loadLaterObjects } from "../src/later-objects.mjs";
import { ignoreProvenance, scan } from "../src/scan.mjs";
import { loadStudioList, normaliseArgs } from "../src/studio-list.mjs";
import { entry, fixtureDump, studioList, tableEntry } from "./fixture.mjs";

describe("drift", () => {
  const list = studioList();
  const { sql } = generate(fixtureDump(), list);

  it("passes against the baseline generated from the same dump, and lists what A1 changes", () => {
    const report = drift(fixtureDump(), sql, list);
    assert.equal(report.pass, true, report.unexpected.join("\n"));
    assert.deepEqual(report.unexpected, []);
    assert.equal(report.counts.live, report.counts.baseline);
    // PUBLIC still holds EXECUTE on the functions whose ACL never revoked it: A1 revokes it.
    assert.ok(
      report.pending.some((p) =>
        p.startsWith("ACL changed by A1: function accounts.credits_balance(uuid)"),
      ),
    );
    assert.ok(!report.pending.some((p) => p.includes("function accounts.seats(uuid)")));
    assert.ok(
      report.pending.some((p) =>
        p.startsWith("policy added by A1: policy accounts.members.members_staff_read"),
      ),
    );
    assert.ok(report.pending.includes("default privilege revoked by A1: accounts tables for anon"));
    assert.deepEqual(report.leftOut, ["function ops.unwrap_key(uuid)"]);
  });

  it("fails on a definition that changed on the live side", () => {
    const live = fixtureDump({ replace: [["user_id uuid NOT NULL", "user_id uuid"]] });
    const report = drift(live, sql, list);
    assert.equal(report.pass, false);
    assert.ok(
      report.unexpected.some((u) => u.startsWith("definition differs: table accounts.members")),
    );
  });

  it("fails on an object that is on neither list", () => {
    const report = drift(fixtureDump({ extra: [tableEntry("ops", "unlisted")] }), sql, list);
    assert.equal(report.pass, false);
    assert.ok(
      report.unexpected.some((u) =>
        u.startsWith("on neither list (live only): table ops.unlisted"),
      ),
    );
  });

  const LATER = [
    {
      migration: "20990101000000_later.sql",
      objects: ["table ops.later_table", "rls ops.later_table"],
    },
  ];
  const laterTable = tableEntry("ops", "later_table");
  const laterRls = entry(
    "later_table",
    "ROW SECURITY",
    "ops",
    "ALTER TABLE ops.later_table ENABLE ROW LEVEL SECURITY;",
  );

  it("expects the objects a later migration adds: pending until applied, then present", () => {
    const before = drift(fixtureDump(), sql, list, LATER);
    assert.equal(before.pass, true, before.unexpected.join("\n"));
    assert.ok(
      before.pending.includes(
        "added by a later migration, not applied yet: table ops.later_table (20990101000000_later.sql)",
      ),
    );
    const after = drift(fixtureDump({ extra: [laterTable, laterRls] }), sql, list, LATER);
    assert.equal(after.pass, true, after.unexpected.join("\n"));
    assert.ok(after.addedLater.some((a) => a.startsWith("table ops.later_table ")));
    assert.ok(after.addedLater.some((a) => a.startsWith("rls ops.later_table ")));
    assert.ok(!after.pending.some((p) => p.includes("later_table")));
  });

  it("fails on a later migration that is only partly there (a table with its RLS gone)", () => {
    const report = drift(fixtureDump({ extra: [laterTable] }), sql, list, LATER);
    assert.equal(report.pass, false);
    assert.ok(
      report.unexpected.includes(
        "partly applied, missing on the live side: rls ops.later_table (20990101000000_later.sql)",
      ),
    );
  });

  it("still fails on an object on no list, and on a later key the baseline already has", () => {
    const report = drift(fixtureDump({ extra: [tableEntry("ops", "unlisted")] }), sql, list, LATER);
    assert.equal(report.pass, false);
    assert.ok(
      report.unexpected.some((u) =>
        u.startsWith("on neither list (live only): table ops.unlisted"),
      ),
    );
    const both = drift(fixtureDump(), sql, list, [
      { migration: "20990101000000_later.sql", objects: ["table accounts.members"] },
    ]);
    assert.equal(both.pass, false);
    assert.ok(
      both.unexpected.includes("on both the baseline and the later list: table accounts.members"),
    );
  });

  it("fails when anon or authenticated would still reach a later object", () => {
    const extra = [
      laterTable,
      laterRls,
      entry("TABLE later_table", "ACL", "ops", "GRANT SELECT ON TABLE ops.later_table TO anon;"),
    ];
    const report = drift(fixtureDump({ extra }), sql, list, LATER);
    assert.equal(report.pass, false);
    assert.ok(
      report.unexpected.includes("still usable by anon after A1: relation ops.later_table"),
    );
  });

  it("fails when anon or authenticated would still reach an adopted object after A1", () => {
    const extra = entry(
      "TABLE cars",
      "ACL",
      "accounts",
      "GRANT SELECT ON TABLE accounts.cars TO authenticated;",
    );
    const report = drift(fixtureDump({ extra: [extra] }), sql, list);
    assert.equal(report.pass, false);
    assert.ok(
      report.unexpected.includes("still usable by authenticated after A1: relation accounts.cars"),
    );
  });

  it("fails when studio_app holds a privilege outside the shared contract", () => {
    const extra = entry(
      "FUNCTION seats(p_org uuid)",
      "ACL",
      "accounts",
      "GRANT ALL ON FUNCTION accounts.seats(p_org uuid) TO studio_app;",
    );
    const report = drift(fixtureDump({ extra: [extra] }), sql, list);
    assert.equal(report.pass, false);
    assert.ok(
      report.unexpected.some((u) =>
        u.includes("outside the shared contract: function accounts.seats(uuid)"),
      ),
    );
  });

  it("lists the Studio objects anon or authenticated can reach, without failing on them", () => {
    const extra = entry(
      "TABLE studio_team_log",
      "ACL",
      "accounts",
      "GRANT SELECT ON TABLE accounts.studio_team_log TO anon;",
    );
    const report = drift(fixtureDump({ extra: [extra] }), sql, list);
    // The Studio function keeps PUBLIC EXECUTE in this fixture (its ACL never revoked it), so it shows too.
    assert.deepEqual(report.studioReachable, [
      "function accounts.studio_team_check(uuid, uuid)",
      "relation accounts.studio_team_log",
    ]);
    assert.equal(report.pass, true);
  });
});

describe("scan", () => {
  it("reports category and line only", () => {
    const findings = scan(
      [
        "select 1;",
        "-- see https://example.invalid/x",
        "insert into t values ('someone@example.org');",
        "select 'a1b2c3d4e5f6a7b8c9d0a1b2c3d4e5f6a7b8';",
        "-- a Realname here",
      ].join("\n"),
      { names: ["Realname"] },
    );
    assert.deepEqual(
      findings.map((f) => `${f.line} ${f.category}`),
      ["2 url", "3 email address", "3 host name", "4 long hex string", "5 real name"],
    );
  });

  it("ignores the provenance line and passes clean SQL", () => {
    const text = `-- (dump sha256 ${"0".repeat(64)})\nselect 1;`;
    assert.deepEqual(scan(text, { ignoreLine: ignoreProvenance }), []);
  });
});

describe("the committed baseline", () => {
  const path = fileURLToPath(
    new URL("../../../supabase/migrations/20261202180000_db1_baseline.sql", import.meta.url),
  );
  const sql = readFileSync(path, "utf8");
  const list = loadStudioList();

  it("passes the scan", () => {
    assert.deepEqual(scan(sql, { ignoreLine: ignoreProvenance }), []);
  });

  it("guards every object and carries no ACL, owner or Studio object inside a block", () => {
    const studioNames = [...list.functions, ...list.relations]
      .filter((o) => o.schema !== "studio")
      .map((o) => o.name);
    for (const [key, block] of parseBlocks(sql)) {
      assert.ok(
        !/^\s*(GRANT|REVOKE|ALTER DEFAULT PRIVILEGES)\b/im.test(block),
        `${key} carries an ACL`,
      );
      assert.ok(!/OWNER TO/i.test(block), `${key} carries an owner`);
      for (const name of studioNames)
        assert.ok(!new RegExp(`\\b${name}\\b`).test(block), `${key} mentions ${name}`);
    }
  });

  it("grants studio_app exactly what the closed list shares", () => {
    const want = [
      ...list.shared.schemaUsage.map((s) => `grant usage on schema ${s} to studio_app;`),
      ...list.shared.functions
        .filter((f) => f.studioAppExecute)
        .map(
          (f) =>
            `grant execute on function ${f.schema}.${f.name}(${normaliseArgs(f.args)}) to studio_app;`,
        ),
    ];
    assert.deepEqual(sql.match(/^grant .+ to studio_app;$/gm), want);
  });

  it("embeds the same Studio list as studio-objects.json in its assert", () => {
    for (const r of list.relations.filter((o) => o.schema !== "studio")) {
      const kind = { table: "r", view: "v", sequence: "S", matview: "m" }[r.kind];
      assert.ok(sql.includes(`('${r.schema}', '${r.name}', '${kind}')`), r.name);
    }
    for (const f of list.functions.filter((o) => o.schema !== "studio")) {
      assert.ok(sql.includes(`('${f.schema}', '${f.name}', '${normaliseArgs(f.args)}')`), f.name);
    }
  });
});

describe("the later migrations (later-objects.json)", () => {
  const migrations = loadLaterObjects();

  it("names migrations that exist, each of which creates every object listed for it", () => {
    for (const m of migrations) {
      const path = fileURLToPath(
        new URL(`../../../supabase/migrations/${m.migration}`, import.meta.url),
      );
      assert.ok(existsSync(path), `${m.migration} is not in supabase/migrations`);
      const sql = readFileSync(path, "utf8");
      for (const key of m.objects) {
        const name = key.split(".").pop();
        // A primary key Postgres names itself (<table>_pkey) is declared as "primary key".
        const said = name.endsWith("_pkey") ? /\bprimary key\b/i.test(sql) : sql.includes(name);
        assert.ok(said, `${m.migration} never mentions ${key}`);
      }
      assert.deepEqual(scan(sql), [], `${m.migration} fails the scan`);
    }
  });

  it("matches the dump entries brochures.model_ids would have, key for key", () => {
    const list = studioList();
    const { sql } = generate(fixtureDump(), list);
    const extra = [
      tableEntry(
        "brochures",
        "model_ids",
        "admin_model_id text NOT NULL,\n    brand_id text NOT NULL",
      ),
      entry(
        "model_ids model_ids_pkey",
        "CONSTRAINT",
        "brochures",
        "ALTER TABLE ONLY brochures.model_ids\n    ADD CONSTRAINT model_ids_pkey PRIMARY KEY (admin_model_id);",
      ),
      entry(
        "model_ids_brand_idx",
        "INDEX",
        "brochures",
        "CREATE INDEX model_ids_brand_idx ON brochures.model_ids USING btree (brand_id);",
      ),
      entry(
        "model_ids_brochure_idx",
        "INDEX",
        "brochures",
        "CREATE INDEX model_ids_brochure_idx ON brochures.model_ids USING btree (brand_id, brochure_model_id);",
      ),
      entry(
        "model_ids model_ids_set_updated_at",
        "TRIGGER",
        "brochures",
        "CREATE TRIGGER model_ids_set_updated_at BEFORE UPDATE ON brochures.model_ids FOR EACH ROW EXECUTE FUNCTION ops.set_updated_at();",
      ),
      entry(
        "model_ids",
        "ROW SECURITY",
        "brochures",
        "ALTER TABLE brochures.model_ids ENABLE ROW LEVEL SECURITY;",
      ),
    ];
    const before = drift(fixtureDump(), sql, list, migrations);
    assert.equal(before.pass, true, before.unexpected.join("\n"));
    assert.equal(before.pending.filter((p) => p.includes("brochures.model_ids")).length, 6);
    const after = drift(fixtureDump({ extra }), sql, list, migrations);
    assert.equal(after.pass, true, after.unexpected.join("\n"));
    assert.equal(after.addedLater.length, 6);
    assert.ok(!after.pending.some((p) => p.includes("model_ids")));
  });

  it("reads A10's NOT VALID foreign keys and its NOT VALID check (a CHECK CONSTRAINT entry)", () => {
    const list = studioList();
    const { sql } = generate(fixtureDump(), list);
    const fk = (schema, table, name, def) =>
      entry(
        `${table} ${name}`,
        "FK CONSTRAINT",
        schema,
        `ALTER TABLE ${schema}.${table}\n    ADD CONSTRAINT ${name} ${def} NOT VALID;`,
      );
    const extra = [
      fk(
        "accounts",
        "organisation_brands",
        "organisation_brands_brand_uuid_fkey",
        "FOREIGN KEY (brand_uuid) REFERENCES public.brands(id) ON DELETE RESTRICT",
      ),
      fk(
        "ops",
        "shared_configs",
        "shared_configs_brand_uuid_fkey",
        "FOREIGN KEY (brand_uuid) REFERENCES public.brands(id) ON DELETE RESTRICT",
      ),
      fk(
        "analytics",
        "daily_model_stats",
        "daily_model_stats_brand_uuid_fkey",
        "FOREIGN KEY (brand_uuid) REFERENCES public.brands(id) ON DELETE RESTRICT",
      ),
      fk(
        "analytics",
        "daily_model_stats",
        "daily_model_stats_model_uuid_fkey",
        "FOREIGN KEY (model_uuid, brand_uuid) REFERENCES public.models(id, brand_id) ON DELETE RESTRICT",
      ),
      entry(
        "daily_model_stats daily_model_stats_model_uuid_brand_ck",
        "CHECK CONSTRAINT",
        "analytics",
        "ALTER TABLE analytics.daily_model_stats\n    ADD CONSTRAINT daily_model_stats_model_uuid_brand_ck CHECK (((model_uuid IS NULL) OR (brand_uuid IS NOT NULL))) NOT VALID;",
      ),
    ];
    const a10 = migrations.filter((m) => m.migration === "20261216220000_catalogue_expand.sql");
    assert.equal(a10.length, 1);
    const before = drift(fixtureDump(), sql, list, a10);
    assert.equal(before.pass, true, before.unexpected.join("\n"));
    assert.equal(before.pending.filter((p) => p.includes("20261216220000")).length, 5);
    const after = drift(fixtureDump({ extra }), sql, list, a10);
    assert.equal(after.pass, true, after.unexpected.join("\n"));
    assert.equal(after.addedLater.length, 5);
    assert.ok(
      after.addedLater.some((a) =>
        a.startsWith(
          "constraint analytics.daily_model_stats.daily_model_stats_model_uuid_brand_ck ",
        ),
      ),
    );
    // Without the check listed, the same dump fails: it is an object on no list.
    const unlisted = drift(fixtureDump({ extra }), sql, list, [
      { ...a10[0], objects: a10[0].objects.filter((o) => !o.endsWith("_brand_ck")) },
    ]);
    assert.equal(unlisted.pass, false);
  });

  it("refuses a key outside the four schemas, of an unknown kind, or a policy or function", () => {
    const dir = mkdtempSync(join(tmpdir(), "later-objects-"));
    try {
      for (const key of [
        "table public.x",
        "widget ops.x",
        "table ops",
        "policy ops.x.x_read",
        "function ops.f(uuid)",
      ]) {
        const file = join(dir, "later.json");
        writeFileSync(
          file,
          JSON.stringify({ migrations: [{ migration: "20990101000000_x.sql", objects: [key] }] }),
        );
        assert.throws(() => loadLaterObjects(file), /unreadable object key/, key);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
