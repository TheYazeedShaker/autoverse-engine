#!/usr/bin/env node
// Generate the DB-1 baseline migration from a schema-only dump (ADR 0027).
//
//   node packages/db-baseline/bin/generate.mjs [--dump <file>] [--out <file>] [--names <file>]
//
// --dump   the schema-only dump (default: nmesis-schema.sql in the OS temp folder). It holds the
//          live schema: keep it outside the repo, and never paste it anywhere.
// --out    where to write the migration (default: the DB-1 migration in supabase/migrations).
// --names  a file of real names to refuse, one per line, kept outside the repo (ADR 0008).
//
// It prints object names, counts and pass/fail only, and exits non-zero if the strip check, the
// scan or anything else fails. Nothing is written unless everything passes.
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { generate } from "../src/generate.mjs";
import { ignoreProvenance, scan } from "../src/scan.mjs";
import { loadStudioList } from "../src/studio-list.mjs";

export const MIGRATION_PATH = fileURLToPath(
  new URL("../../../supabase/migrations/20261202180000_db1_baseline.sql", import.meta.url),
);

const args = parseArgs(process.argv.slice(2));
const dumpPath = args.dump ?? join(tmpdir(), "nmesis-schema.sql");
const outPath = args.out ?? MIGRATION_PATH;
const names = args.names ? readFileSync(args.names, "utf8").split(/\r?\n/) : [];

let result;
try {
  result = generate(readFileSync(dumpPath, "utf8"), loadStudioList());
} catch (err) {
  console.error(String(err.message ?? err));
  process.exit(1);
}

const { sql, report } = result;
const findings = scan(sql, { names, ignoreLine: ignoreProvenance });

const out = [];
out.push("DB-1 baseline generator");
out.push(`  adopted objects: ${fmt(report.adopted)}`);
out.push(`  Studio objects stripped (with what hangs off them): ${report.stripped.length}`);
for (const k of report.stripped) out.push(`    - ${k}`);
out.push(`  Studio-list objects not in the dump: ${report.studioMissing.length}`);
for (const k of report.studioMissing) out.push(`    - ${k}`);
out.push(`  key-handling functions left out: ${report.keyHandling.length}`);
for (const k of report.keyHandling) out.push(`    - ${k}`);
out.push(`  owners (default privileges revoked for): ${report.owners.join(", ")}`);
out.push(`  studio_app grants by name: ${report.studioAppGrants.length}`);
out.push(`  service_role grants kept: ${report.serviceRoleGrants}`);
out.push(`  EXECUTE revoked from public, anon, authenticated: ${report.revokes.length}`);
out.push(`  staff-read policies: ${report.staffRead.length}`);
out.push(`  no staff-read policy: ${report.noStaffRead.length}`);
for (const k of report.noStaffRead) out.push(`    - ${k}`);
out.push(`  strip check: PASS`);
out.push(
  `  scan (secrets, identifiers, real names: ${names.length} listed): ${findings.length ? "FAIL" : "PASS"}`,
);
for (const f of findings) out.push(`    - ${f.category} at line ${f.line}`);
console.log(out.join("\n"));

if (findings.length) process.exit(1);
writeFileSync(outPath, sql.endsWith("\n") ? sql : `${sql}\n`);
console.log(`  written: ${outPath}`);

function fmt(counts) {
  return Object.entries(counts)
    .map(([k, v]) => `${v} ${k}`)
    .join(", ");
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const m = /^--(dump|out|names)$/.exec(argv[i]);
    if (!m) throw new Error(`unknown argument ${argv[i]}`);
    out[m[1]] = argv[i + 1];
    i += 1;
  }
  return out;
}
