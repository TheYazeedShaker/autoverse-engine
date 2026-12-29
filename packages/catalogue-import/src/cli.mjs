// @ts-check
// The owner's command. docs/runbooks/catalogue-import.md has the steps.
//   node src/cli.mjs --data <folder> [--answers <file>] [--report <file>] [--apply <plan name>]
// CATALOGUE_DB_URL is the connection string. Without --apply it only reads.
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { planImport } from "./plan.mjs";
import { formatReport, isEmpty } from "./report.mjs";
import { PRESENT_SQL, snapshotExpression } from "./snapshot.mjs";
import { readAnswers, readFiles } from "./sources.mjs";
import { fingerprint, importScript } from "./sql.mjs";

/** @returns {NodeJS.ProcessEnv} the connection as libpq's variables, so the password is never in a process list */
function connection() {
  const raw = process.env.CATALOGUE_DB_URL;
  if (!raw) throw new Error("set CATALOGUE_DB_URL to the database's connection string");
  /** @type {URL} */
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("CATALOGUE_DB_URL is not a connection string");
  }
  const { CATALOGUE_DB_URL: _, ...env } = process.env;
  const local = ["localhost", "127.0.0.1"].includes(url.hostname);
  return {
    ...env,
    PGHOST: url.hostname,
    PGPORT: url.port || "5432",
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: url.pathname.slice(1) || "postgres",
    PGSSLMODE: url.searchParams.get("sslmode") ?? (local ? "prefer" : "require"),
  };
}

/** @param {NodeJS.ProcessEnv} env @param {string} sql */
function psql(env, sql) {
  const run = spawnSync("psql", ["-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-f", "-"], {
    env,
    input: sql,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  if (run.error) throw new Error(`psql didn't run: ${run.error.message}`);
  if (run.status !== 0) throw new Error(run.stderr.trim());
  return run.stdout.trim();
}

/** @param {string} statement */
const readOnly = (statement) => `begin transaction read only;\n${statement};\nrollback;\n`;

function main() {
  const { values } = parseArgs({
    options: {
      data: { type: "string" },
      answers: { type: "string" },
      report: { type: "string" },
      apply: { type: "string" },
    },
  });
  if (!values.data) throw new Error("say where the data files are: --data <folder>");
  const env = connection();
  const files = readFiles(values.data);
  const answers = readAnswers(values.answers);
  const present = JSON.parse(psql(env, readOnly(PRESENT_SQL)));
  const [hash = "", ...body] = psql(
    env,
    readOnly(
      `select pg_catalog.md5(s::text) || E'\\n' || s::text from (select ${snapshotExpression(present)} as s) x`,
    ),
  ).split("\n");
  const plan = planImport(files, JSON.parse(body.join("\n")), answers);
  const name = fingerprint(plan);
  const text = formatReport(plan);
  process.stdout.write(text);
  if (values.report) writeFileSync(values.report, text, { mode: 0o600 });
  if (isEmpty(plan)) return;
  if (!values.apply) {
    process.stdout.write(
      `\nThis was a dry run: nothing was written.\nTo import exactly this, run it again with --apply ${name}\n`,
    );
    return;
  }
  if (values.apply !== name) {
    throw new Error(
      `this is not the plan you read (${values.apply}): the data or the database changed. Nothing was written. The new plan is ${name}`,
    );
  }
  psql(env, importScript(plan, present, hash));
  process.stdout.write("\nImported.\n");
}

try {
  main();
} catch (err) {
  process.stderr.write(`\nStopped: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
}
