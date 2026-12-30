// @ts-check
// The dry run, on a machine: node src/settings-cli.mjs --data <folder> (--snapshot <file> | --plan <file>)
// It reads files and prints. It has no connection to anything and writes nothing. The snapshot is what
// public.catalogue_import_snapshot() returned, saved as JSON; the plan is one that was applied.
// Ends with 1 when a value differs or a car can't be built, so it can stand in the way of a next step.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { readFolder } from "./folder.mjs";
import { afterPlan, checkSettings, formatCheck } from "./settings-files.mjs";
import { emptySnapshot } from "./snapshot.mjs";

const { values } = parseArgs({
  options: {
    data: { type: "string" },
    snapshot: { type: "string" },
    plan: { type: "string" },
  },
});
if (!values.data || !(values.snapshot || values.plan))
  throw new Error(
    "say where the files are: --data <folder>, and --snapshot <file> or --plan <file>",
  );
const read = (/** @type {string} */ file) => JSON.parse(readFileSync(file, "utf8"));
const db = values.snapshot
  ? read(values.snapshot).snapshot
  : afterPlan(read(values.plan ?? ""), emptySnapshot());
const check = checkSettings(readFolder(values.data), db);
process.stdout.write(formatCheck(check));
process.exitCode = check.cars.some((c) => c.problem || c.values.length > 0) ? 1 : 0;
