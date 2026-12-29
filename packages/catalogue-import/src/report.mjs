// @ts-check
/** @typedef {import("./plan.mjs").Plan} Plan */

/** @param {Pick<Plan, "inserts" | "updates">} plan */
export const isEmpty = (plan) =>
  [plan.inserts, plan.updates].every((t) => Object.values(t).every((rows) => rows.length === 0));

/** The diff report as text. It names brands and prices: keep it out of any repository. @param {import("./plan.mjs").Report} report */
export function formatReport(report) {
  const { counts, needsOwner, unmapped, disagreements, changes, kept, notes } = report;
  const rows = Object.entries(counts).map(([kind, c]) => [
    kind,
    ...[
      c.found,
      c.added,
      c.changed,
      c.same,
      Math.max(0, c.found - c.added - c.changed - c.same),
    ].map(String),
  ]);
  const table = [["", "in today's data", "new", "changed", "same", "not imported"], ...rows]
    .map(([head = "", ...cells]) => head.padEnd(20) + cells.map((c) => c.padStart(17)).join(""))
    .join("\n");
  /** @param {string} title @param {string[]} lines */
  const section = (title, lines) =>
    lines.length === 0
      ? ""
      : `\n${title} (${lines.length})\n${lines.map((l) => `  - ${l}`).join("\n")}\n`;
  return [
    "CATALOGUE IMPORT: what it would do\n\n",
    table,
    "\n",
    section("Needs an answer from you", needsOwner),
    section("The two sources disagree", disagreements),
    section("Doesn't map", unmapped),
    section("Changed since the last import", changes),
    section("Kept as it is in the Engine", kept),
    section("Good to know", notes),
  ].join("");
}
