// @ts-check
// The report, on a machine: node src/cli.mjs --data <folder> [--answers <file>] [--snapshot <file>]
// It reads files and prints; it has no connection to anything. The snapshot is what
// public.catalogue_import_snapshot() returned, saved as JSON; without it, the tables count as empty.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { checkCars } from "./check.mjs";
import { readFolder } from "./folder.mjs";
import { formatReport } from "./report.mjs";
import { emptySnapshot } from "./snapshot.mjs";

const { values } = parseArgs({
  options: {
    data: { type: "string" },
    answers: { type: "string" },
    snapshot: { type: "string" },
  },
});
if (!values.data) throw new Error("say where the data files are: --data <folder>");
const result = checkCars({
  texts: readFolder(values.data),
  answers: values.answers ? readFileSync(values.answers, "utf8") : undefined,
  now: values.snapshot
    ? JSON.parse(readFileSync(values.snapshot, "utf8"))
    : { hash: "", snapshot: emptySnapshot() },
});
process.stdout.write(formatReport(result.report));
process.stdout.write(
  "plan_name" in result ? `\nPlan ${result.plan_name}\n` : "\nNothing to import.\n",
);
