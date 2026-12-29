// @ts-check
// One check, from what was read to what is stored. Pure: the job worker and the command line both use it.
import { createHash } from "node:crypto";
import { canonical } from "./ids.mjs";
import { planImport } from "./plan.mjs";
import { isEmpty } from "./report.mjs";
import { parseAnswers, parseFiles } from "./sources.mjs";

/** Names what a plan writes: the same files, answers and database always give the same name. @param {{ inserts: unknown, updates: unknown }} writes */
export const planName = (writes) =>
  createHash("sha256").update(canonical(writes)).digest("hex").slice(0, 12);

/**
 * @param {{ texts: ReadonlyMap<string, string>, answers: string | undefined, now: { hash: string, snapshot: import("./snapshot.mjs").Snapshot } }} from
 * @returns {{ report: import("./plan.mjs").Report } | { report: import("./plan.mjs").Report, plan_name: string, plan: Pick<import("./plan.mjs").Plan, "inserts" | "updates">, snapshot_hash: string }}
 */
export function checkCars({ texts, answers, now }) {
  const { inserts, updates, report } = planImport(
    parseFiles(texts),
    now.snapshot,
    parseAnswers(answers),
  );
  if (isEmpty({ inserts, updates })) return { report };
  const plan = { inserts, updates };
  return { report, plan_name: planName(plan), plan, snapshot_hash: now.hash };
}
