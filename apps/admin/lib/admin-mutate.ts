import "server-only";
import { z } from "zod";
import type { SupabaseConfig } from "./auth/config";
import type { Logger } from "./log";

// The admin-mutate function (A4b), called from the admin's server with the signed-in person's own access
// token and the public key. The database decides everything; this carries one action and reads the
// answer. Three rules:
//   - "done" only when the function itself says so, for this action. A timeout, a lost connection or an
//     answer of any other shape is "unconfirmed": it may have landed. Never retried;
//   - a missing function (Supabase answers 404 in its own shape) or one without its settings is "not
//     ready", never an error page;
//   - an answer can hold a person's full contact details, so it goes to the caller only. The log line
//     has the action, the outcome and the trace id the audit entry carries.

/** Longer than the function's own 10 s for the database, so its answer about a timeout arrives. */
export const ADMIN_MUTATE_TIMEOUT_MS = 15_000;

const Done = z.object({ action: z.string(), data: z.unknown() });
/** Every answer the function writes carries both; the platform's own errors carry neither. */
const Refused = z.object({ error: z.string().min(1), trace_id: z.string() });
const NotConfigured = z.object({ error: z.literal("Not configured.") });

export type MutateResult =
  | { kind: "done"; data: unknown }
  /** Nothing happened. `message` is the function's own sentence, written for staff. */
  | { kind: "refused"; message: string }
  | { kind: "not_ready" }
  | { kind: "signed_out" }
  | { kind: "not_allowed" }
  | { kind: "unconfirmed" };

export async function callAdminMutate(
  config: SupabaseConfig,
  accessToken: string,
  action: string,
  input: Record<string, unknown>,
  log: Logger,
  timeoutMs: number = ADMIN_MUTATE_TIMEOUT_MS,
  /** client-people sends an email too, and answers in the same shape. */
  fn: "admin-mutate" | "client-people" = "admin-mutate",
): Promise<MutateResult> {
  // The admin's own trace id can have characters the audit log refuses. Logged, so the two can be joined.
  const auditTrace = crypto.randomUUID();
  const started = Date.now();
  const finish = (outcome: string, status: number | null, result: MutateResult) => {
    const level =
      result.kind === "done" ? "info" : result.kind === "unconfirmed" ? "error" : "warn";
    log(level, "admin_mutate_call", {
      ...(fn === "admin-mutate" ? {} : { function: fn }),
      action,
      outcome,
      status,
      audit_trace_id: auditTrace,
      ms: Date.now() - started,
    });
    return result;
  };

  let response: Response;
  let body: unknown = null;
  try {
    response = await fetch(`${config.url.replace(/\/+$/, "")}/functions/v1/${fn}`, {
      method: "POST",
      headers: {
        apikey: config.anonKey,
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
        "x-trace-id": auditTrace,
      },
      body: JSON.stringify({ action, input, trace_id: auditTrace }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await response.text();
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  } catch (err) {
    return finish(err instanceof Error ? err.name : "unknown", null, { kind: "unconfirmed" });
  }
  const { status } = response;

  if (response.ok) {
    const done = Done.safeParse(body);
    return done.success && done.data.action === action
      ? finish("done", status, { kind: "done", data: done.data.data })
      : finish("unexpected_answer", status, { kind: "unconfirmed" });
  }
  const answer = Refused.safeParse(body);
  if (
    (status === 404 && !answer.success) ||
    (status === 503 && NotConfigured.safeParse(body).success)
  )
    return finish("not_ready", status, { kind: "not_ready" });
  if (status === 401) return finish("signed_out", status, { kind: "signed_out" });
  if (!answer.success) return finish("unexpected_answer", status, { kind: "unconfirmed" });
  if (status === 403) return finish("not_allowed", status, { kind: "not_allowed" });
  // 502 and 504: the database wasn't reached, or didn't answer in time. It may have been saved.
  if (status > 500) return finish("no_answer", status, { kind: "unconfirmed" });
  return finish("refused", status, { kind: "refused", message: asSentence(answer.data.error) });
}

/** "note must be 1 to 2000 characters" as a sentence. */
export function asSentence(text: string): string {
  const plain = text.trim();
  const start = plain.charAt(0).toLocaleUpperCase("en") + plain.slice(1);
  return /[.!?]$/.test(start) ? start : `${start}.`;
}
