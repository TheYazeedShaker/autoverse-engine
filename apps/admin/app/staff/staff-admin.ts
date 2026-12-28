import "server-only";
import { z } from "zod";
import type { SupabaseConfig } from "../../lib/auth/config";
import type { Logger } from "../../lib/log";
import type { StaffActionResult, StaffRequest } from "./contract";
import { failureCopy } from "./copy";

// The staff-admin function (A7a), called from the admin's server with the person's own access token
// and the public key. The function and the database decide everything; this only carries the request
// and reads the answer. Two rules:
//   - "done" only when the function itself says so, for this action. A 200 of any other shape, a
//     timeout or a lost connection is "unconfirmed": it may have landed. Never retried;
//   - a missing function (Supabase answers 404 in its own shape) or one without its settings (503,
//     "Not configured.") is "not switched on yet", never an error page.

export const STAFF_ADMIN_TIMEOUT_MS = 30_000;
export const PROBE_TIMEOUT_MS = 3_000;

const Done = z.object({ action: z.string(), data: z.record(z.string(), z.unknown()) });
/** Every answer handler.ts writes carries both; the platform's own errors carry neither. */
const Refused = z.object({ error: z.string().min(1), trace_id: z.string() });
const NotConfigured = z.object({ error: z.literal("Not configured.") });

const endpoint = (config: SupabaseConfig) =>
  `${config.url.replace(/\/+$/, "")}/functions/v1/staff-admin`;

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/** Missing, or deployed without its settings. */
function notReady(status: number, body: unknown): boolean {
  if (status === 404) return !Refused.safeParse(body).success;
  return status === 503 && NotConfigured.safeParse(body).success;
}

export async function callStaffAdmin(
  config: SupabaseConfig,
  accessToken: string,
  request: StaffRequest,
  log: Logger,
  timeoutMs: number = STAFF_ADMIN_TIMEOUT_MS,
): Promise<StaffActionResult> {
  // The function's audit rows and log lines carry this id; the admin's own trace id can have
  // characters it refuses. Logged here, so the two can be joined.
  const auditTrace = crypto.randomUUID();
  const started = Date.now();
  const finish = (outcome: string, status: number | null, result: StaffActionResult) => {
    const level = result.kind === "done" ? "info" : result.kind === "refused" ? "warn" : "error";
    log(level, "staff_admin_call", {
      action: request.action,
      outcome,
      status,
      audit_trace_id: auditTrace,
      ms: Date.now() - started,
    });
    return result;
  };
  const unconfirmed = { kind: "unconfirmed", message: failureCopy.unconfirmed } as const;
  const refused = (message: string) => ({ kind: "refused", message }) as const;

  let response: Response;
  let body: unknown;
  try {
    response = await fetch(endpoint(config), {
      method: "POST",
      headers: {
        apikey: config.anonKey,
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
        "x-trace-id": auditTrace,
      },
      body: JSON.stringify({ ...request, trace_id: auditTrace }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    body = await readJson(response);
  } catch (err) {
    return finish(err instanceof Error ? err.name : "unknown", null, unconfirmed);
  }
  const { status } = response;

  if (response.ok) {
    const done = Done.safeParse(body);
    return done.success && done.data.action === request.action
      ? finish("done", status, { kind: "done" })
      : finish("unexpected_answer", status, unconfirmed);
  }
  if (notReady(status, body)) return finish("not_ready", status, refused(failureCopy.notReady));
  if (status === 401) return finish("signed_out", status, refused(failureCopy.signInAgain));
  const answer = Refused.safeParse(body);
  if (!answer.success) return finish("unexpected_answer", status, unconfirmed);
  if (status === 403) {
    const twoStep = answer.data.error.includes("aal2");
    return finish(
      twoStep ? "two_step" : "not_allowed",
      status,
      refused(twoStep ? failureCopy.twoStepAgain : failureCopy.notAllowed),
    );
  }
  // The function's own sentence: written for staff, with no email or name in it. From 500 up some of
  // it may have happened (an invite sent but its role not saved, a timeout), so it is unconfirmed.
  const message = asSentence(answer.data.error);
  return status >= 500
    ? finish("failed", status, { kind: "unconfirmed", message })
    : finish("refused", status, refused(message));
}

/** "this is the last active owner (superadmin): …" as a sentence, without the internal role name. */
export function asSentence(text: string): string {
  const plain = text.replace(/ \(superadmin\)/g, "").trim();
  const start = plain.charAt(0).toLocaleUpperCase("en") + plain.slice(1);
  return /[.!?]$/.test(start) ? start : `${start}.`;
}

/**
 * Is the function there? A GET, which it refuses before reading anything (405), so asking changes
 * nothing. Only a clear "missing" or "no settings" is false; when unsure, the action itself says.
 */
export async function staffAdminReady(config: SupabaseConfig, log: Logger): Promise<boolean> {
  try {
    const response = await fetch(endpoint(config), {
      headers: { apikey: config.anonKey },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    if (!notReady(response.status, await readJson(response))) return true;
    log("warn", "staff_admin_not_ready", { status: response.status });
    return false;
  } catch (err) {
    log("warn", "staff_admin_unreachable", { reason: err instanceof Error ? err.name : "unknown" });
    return true;
  }
}
