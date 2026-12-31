import "server-only";
import { z } from "zod";
import type { LiveConfig } from "../../../lib/live/read";
import type { Logger } from "../../../lib/log";

// The two things only today's configurator server can do: send the email of a claimed invoice, and run the nightly
// money work now. Asked once, never again by itself. What it answers is read by its code, not by its status.
// Nothing is logged but the outcome.

const SEND_MS = 25_000;
const RUN_MS = 25_000;

type Answer = { body: Record<string, unknown>; ok: boolean; status: number } | null;

async function post(
  source: LiveConfig,
  path: string,
  body: unknown,
  timeoutMs: number,
): Promise<Answer> {
  try {
    const response = await fetch(`${source.origin}/api/internal/${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${source.secret}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    // An older server has no address for a report yet: then nothing was taken.
    if (response.status === 404) return { body: {}, ok: false, status: 404 };
    const said = z.record(z.string(), z.unknown()).safeParse(await response.json());
    return said.success ? { body: said.data, ok: response.ok, status: response.status } : null;
  } catch {
    return null;
  }
}

/** It refused before it took the claim, so no email left for this one. */
const NOT_TAKEN: ReadonlySet<unknown> = new Set([
  "bad_request",
  "unauthorised",
  "post_only",
  "too_large",
  "busy",
  "off",
  "not_switched",
  "no_email",
]);

export type Sending =
  | "sent"
  | "failed"
  /** Never taken: the claim can be given back. */
  | "not_started"
  | "no_email"
  /** Nobody can say: the invoice's own page has it. */
  | "unknown";

export async function sendClaimed(
  source: LiveConfig,
  sendId: string,
  log: Logger,
  /** A client's monthly report goes the same way (app/clients/report). */
  what: "invoice" | "report" = "invoice",
): Promise<{ outcome: Sending; recorded: boolean }> {
  const answer = await post(source, `${what}-send`, { send_id: sendId }, SEND_MS);
  const said = answer && (answer.ok ? answer.body.outcome : answer.body.error);
  const outcome: Sending =
    answer?.ok && (said === "sent" || said === "failed")
      ? said
      : answer &&
          !answer.ok &&
          (NOT_TAKEN.has(said) || (what === "report" && answer.status === 404))
        ? said === "no_email"
          ? "no_email"
          : "not_started"
        : "unknown";
  // It says so when the database didn't take the outcome: then the invoice still asks a person.
  const recorded = answer?.body.recorded !== false;
  log(outcome === "sent" && recorded ? "info" : "error", `${what}_send`, {
    outcome,
    recorded,
    code: typeof said === "string" && /^[a-z_]{1,40}$/.test(said) ? said : "no_answer",
  });
  return { outcome, recorded };
}

const Ran = z.object({
  drafted: z.number().int().nonnegative(),
  overdue: z.number().int().nonnegative(),
  failed: z.array(z.string()),
});
export type MoneyRun =
  | { kind: "ran"; drafted: number; overdue: number; failed: boolean }
  | { kind: "running" | "off" | "no_answer" };

export async function runMoney(source: LiveConfig, log: Logger): Promise<MoneyRun> {
  const answer = await post(source, "money-run", {}, RUN_MS);
  const ran = answer?.ok ? Ran.safeParse(answer.body) : null;
  const said = answer?.body.error;
  const run: MoneyRun = ran?.success
    ? {
        kind: "ran",
        drafted: ran.data.drafted,
        overdue: ran.data.overdue,
        failed: ran.data.failed.length > 0,
      }
    : said === "running"
      ? { kind: "running" }
      : answer && !answer.ok && NOT_TAKEN.has(said)
        ? { kind: "off" }
        : { kind: "no_answer" };
  log(run.kind === "ran" && !run.failed ? "info" : "error", "money_run", { outcome: run.kind });
  return run;
}
