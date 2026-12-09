#!/usr/bin/env node
// The drift check, run by hand (ADR 0027 decision 2). Never in CI, never on a timer.
//
//   pg_dump "$DB_URL" --schema-only -n accounts -n ops -n analytics -n brochures -f <temp file>
//   node packages/db-baseline/bin/drift-check.mjs [--dump <file>] [--migration <file>]
//
// --dump       a schema-only dump of the live project (default: nmesis-schema.sql in the OS temp
//              folder). Keep it outside the repo.
// --migration  the committed baseline (default: the DB-1 migration).
//
// Prints object names and hashes only. Exit code 0 means no unexpected difference; 1 means drift.
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { drift } from "../src/drift.mjs";
import { loadLaterObjects } from "../src/later-objects.mjs";
import { loadStudioList } from "../src/studio-list.mjs";

const MIGRATION_PATH = fileURLToPath(
  new URL("../../../supabase/migrations/20261202180000_db1_baseline.sql", import.meta.url),
);

const args = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) {
  const m = /^--(dump|migration)$/.exec(argv[i]);
  if (!m) {
    console.error(`unknown argument ${argv[i]}`);
    process.exit(2);
  }
  args[m[1]] = argv[i + 1];
}

const report = drift(
  readFileSync(args.dump ?? join(tmpdir(), "nmesis-schema.sql"), "utf8"),
  readFileSync(args.migration ?? MIGRATION_PATH, "utf8"),
  loadStudioList(),
  loadLaterObjects(),
);

const out = ["DB-1 drift check"];
out.push(
  `  objects: live ${report.counts.live}, baseline ${report.counts.baseline}; definitions hash ${report.definitionsHash}`,
);
out.push(`  prosecdef differences: ${report.traitDiffs.prosecdef.length}`);
out.push(`  proconfig differences: ${report.traitDiffs.proconfig.length}`);
out.push(`  key-handling functions left out: ${report.leftOut.length}`);
for (const k of report.leftOut) out.push(`    - ${k}`);
out.push(`  unexpected differences: ${report.unexpected.length}`);
for (const k of report.unexpected) out.push(`    - ${k}`);
out.push(
  `  intended changes still to apply (empty once A1 and the later migrations have applied): ${report.pending.length}`,
);
for (const k of report.pending) out.push(`    - ${k}`);
out.push(`  objects added by later migrations, present: ${report.addedLater.length}`);
for (const k of report.addedLater) out.push(`    - ${k}`);
out.push(`  Studio objects anon or authenticated can reach: ${report.studioReachable.length}`);
for (const k of report.studioReachable) out.push(`    - ${k}`);
out.push(`  result: ${report.pass ? "PASS" : "FAIL"}`);
console.log(out.join("\n"));
process.exit(report.pass ? 0 : 1);
