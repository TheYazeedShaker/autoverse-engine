import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { drift, parseBlocks } from "../src/drift.mjs";
import { generate } from "../src/generate.mjs";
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
