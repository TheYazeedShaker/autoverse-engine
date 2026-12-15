// admin-mutate's request handling, free of Deno so it is unit tested in Node. index.ts is the thin
// Deno shell that reads the env and calls handle().
//
// One request is one action, or a batch of up to MAX_BATCH run in order, stopping at the first
// failure. Every item is validated before any is run, so a typo never half-runs a batch. Each item
// is a POST to PostgREST's /rest/v1/rpc/<name> with the CALLER's bearer token and the publishable
// (anon) key: the RPC runs as that user and makes every access decision itself (ADR 0032 item 13).
// This function holds no service-role key, and refuses a service-role token sent to it.
//
// Writes are not idempotent, so nothing is retried. A timeout is reported as unknown (the write may
// have landed), never as a failure to repeat blindly.
import { z } from "zod";
import { bearerToken } from "../shared/auth.ts";
import {
  adminCorsHeaders,
  adminPreflightResponse,
  decideOrigin,
  type OriginDecision,
} from "../shared/admin-cors.ts";
import type { Logger } from "../shared/log.ts";
import { GENERIC_ERROR, SIGN_IN_AGAIN, mapRpcError } from "./errors.ts";
import { tokenKey, type AttemptLimiter } from "./limit.ts";
import { ACTION_NAMES, prepare, type ActionName, type PreparedCall } from "./registry.ts";

export const MAX_BATCH = 20;
export const MAX_BODY_BYTES = 64 * 1024;
export const RPC_TIMEOUT_MS = 10_000;
const TRACE_ID = /^[A-Za-z0-9-]{8,64}$/;

export const TIMEOUT_ERROR =
  "The database did not answer in time. The change may or may not have been saved: check before trying again.";
export const UNREACHABLE_ERROR = "The database could not be reached. Try again shortly.";

export interface MutateDeps {
  supabaseUrl: string;
  /** The publishable (anon) key: PostgREST's `apikey`. Never the service-role key. */
  anonKey: string;
  allowedOrigins: readonly string[];
  fetch: typeof fetch;
  log: Logger;
  limiter: AttemptLimiter;
  timeoutMs?: number;
  newTraceId?: () => string;
  now?: () => number;
}

const traceIdSchema = z.string().regex(TRACE_ID, "trace_id must be 8 to 64 letters, digits or -");
const actionSchema = z.enum(ACTION_NAMES, {
  error: `action must be one of: ${ACTION_NAMES.join(", ")}`,
});
const itemSchema = z.strictObject({ action: actionSchema, input: z.unknown() });
const singleSchema = z.strictObject({
  action: actionSchema,
  input: z.unknown(),
  trace_id: traceIdSchema.optional(),
});
const batchSchema = z.strictObject({
  items: z
    .array(itemSchema)
    .min(1, "items must hold at least one action")
    .max(MAX_BATCH, `items may hold at most ${MAX_BATCH} actions`),
  trace_id: traceIdSchema.optional(),
});

type FieldIssue = { path: string; message: string };

export type ItemResult =
  | { action: ActionName; outcome: "done"; data: unknown }
  | { action: ActionName; outcome: "failed"; status: number; error: string }
  | { action: ActionName; outcome: "skipped" };

export async function handle(request: Request, deps: MutateDeps): Promise<Response> {
  const started = (deps.now ?? Date.now)();
  const origin = decideOrigin(request.headers.get("origin"), deps.allowedOrigins);
  const headerTrace = request.headers.get("x-trace-id")?.trim() ?? "";
  let traceId = TRACE_ID.test(headerTrace) ? headerTrace : (deps.newTraceId ?? newUuid)();
  const reply = (body: Record<string, unknown>, status: number, extra?: Record<string, string>) =>
    json({ ...body, trace_id: traceId }, status, origin, traceId, extra);
  const finish = (outcome: string, status: number, fields: Record<string, unknown> = {}) =>
    deps.log(status >= 500 ? "error" : status >= 400 ? "warn" : "info", "admin_mutate_request", {
      trace_id: traceId,
      outcome,
      status,
      ms: (deps.now ?? Date.now)() - started,
      ...fields,
    });

  // A browser on another site: no CORS headers, no work. (No Origin = not a browser; see admin-cors.)
  if (origin.kind === "refused") {
    finish("origin_refused", 403);
    return reply({ error: "This origin may not call this function." }, 403);
  }
  if (request.method === "OPTIONS") {
    return origin.kind === "allowed"
      ? adminPreflightResponse(origin)
      : reply({ error: "Use POST." }, 405);
  }
  if (request.method !== "POST") return reply({ error: "Use POST." }, 405, { allow: "POST" });

  const jwt = bearerToken(request.headers.get("authorization"));
  const claims = jwt ? unverifiedClaims(jwt) : null;
  if (!jwt || !claims) {
    finish("no_token", 401);
    return reply({ error: "Sign in required." }, 401);
  }
  // Only a signed-in user's token goes on. A service-role (or anon) token is refused here, so this
  // function never sends one to the database, whoever holds it. PostgREST verifies the signature.
  if (claims.role !== "authenticated") {
    finish("not_a_user_token", 401);
    return reply({ error: SIGN_IN_AGAIN }, 401);
  }

  const parsed = await readBody(request);
  if (!parsed.ok) {
    finish("bad_body", parsed.status);
    return reply({ error: parsed.error }, parsed.status);
  }

  const envelope = parseEnvelope(parsed.body);
  if (!envelope.ok) {
    finish("invalid", 400);
    return reply({ error: "The request is not valid.", fields: envelope.issues }, 400);
  }
  if (envelope.traceId) traceId = envelope.traceId;

  const calls: PreparedCall[] = [];
  const issues: FieldIssue[] = [];
  envelope.items.forEach((item, index) => {
    const prefix = envelope.batch ? `items.${index}.input` : "input";
    const result = prepare(item.action, item.input, prefix);
    if (result.ok) calls.push(result.call);
    else issues.push(...result.issues);
  });
  if (issues.length > 0) {
    finish("invalid", 400, { actions: envelope.items.map((i) => i.action) });
    return reply({ error: "The request is not valid.", fields: issues }, 400);
  }

  if (!deps.limiter.take(await tokenKey(jwt), calls.length)) {
    finish("rate_limited_here", 429, { items: calls.length });
    return reply({ error: "Too many requests. Try again in a minute." }, 429, {
      "retry-after": "60",
    });
  }

  const results: ItemResult[] = [];
  let failedStatus: number | null = null;
  for (const call of calls) {
    if (failedStatus !== null) {
      results.push({ action: call.action, outcome: "skipped" });
      continue;
    }
    const result = await runCall(call, jwt, traceId, deps);
    results.push(result);
    if (result.outcome === "failed") failedStatus = result.status;
  }

  const done = results.filter((r) => r.outcome === "done").length;
  const status = failedStatus ?? 200;
  finish(failedStatus === null ? "done" : "failed", status, {
    batch: envelope.batch,
    items: calls.length,
    done,
  });
  const retryAfter = status === 429 ? { "retry-after": "60" } : undefined;

  if (!envelope.batch) {
    const only = results[0]!;
    return only.outcome === "done"
      ? reply({ action: only.action, data: only.data }, 200)
      : reply(
          { action: only.action, error: only.outcome === "failed" ? only.error : GENERIC_ERROR },
          status,
          retryAfter,
        );
  }
  // Items before a failure were saved; they are not undone (each RPC is its own transaction).
  return reply({ ok: failedStatus === null, results }, status, retryAfter);
}

async function runCall(
  call: PreparedCall,
  jwt: string,
  traceId: string,
  deps: MutateDeps,
): Promise<ItemResult> {
  const started = (deps.now ?? Date.now)();
  const logItem = (outcome: string, status: number, code?: string) =>
    deps.log(status >= 500 ? "error" : status >= 400 ? "warn" : "info", "admin_mutate_item", {
      trace_id: traceId,
      action: call.action,
      rpc: call.rpc,
      area: call.area,
      access: call.access,
      outcome,
      status,
      ...(code ? { code } : {}),
      ms: (deps.now ?? Date.now)() - started,
      ...call.logIds,
    });

  let response: Response;
  try {
    response = await deps.fetch(`${deps.supabaseUrl.replace(/\/+$/, "")}/rest/v1/rpc/${call.rpc}`, {
      method: "POST",
      headers: {
        apikey: deps.anonKey,
        authorization: `Bearer ${jwt}`,
        "content-type": "application/json",
        accept: "application/json",
        "x-trace-id": traceId,
      },
      body: JSON.stringify(call.args(traceId)),
      signal: AbortSignal.timeout(deps.timeoutMs ?? RPC_TIMEOUT_MS),
    });
  } catch (error) {
    // No retry: a write is not idempotent. A timeout leaves its outcome unknown.
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logItem(timedOut ? "timeout" : "unreachable", timedOut ? 504 : 502);
    return timedOut
      ? { action: call.action, outcome: "failed", status: 504, error: TIMEOUT_ERROR }
      : { action: call.action, outcome: "failed", status: 502, error: UNREACHABLE_ERROR };
  }

  let body: unknown = null;
  try {
    const text = await response.text();
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }

  if (response.ok) {
    logItem("done", 200);
    return { action: call.action, outcome: "done", data: body };
  }
  const mapped = mapRpcError(response.status, body);
  const code =
    body && typeof body === "object" && typeof (body as { code?: unknown }).code === "string"
      ? String((body as { code: string }).code).slice(0, 16)
      : undefined;
  logItem("refused", mapped.status, code);
  return { action: call.action, outcome: "failed", status: mapped.status, error: mapped.error };
}

type Envelope =
  | {
      ok: true;
      batch: boolean;
      traceId?: string;
      items: { action: ActionName; input: unknown }[];
    }
  | { ok: false; issues: FieldIssue[] };

function parseEnvelope(body: unknown): Envelope {
  const isBatch = body !== null && typeof body === "object" && "items" in body;
  const result = isBatch ? batchSchema.safeParse(body) : singleSchema.safeParse(body);
  if (!result.success) {
    return {
      ok: false,
      issues: result.error.issues.map((issue) => ({
        path: issue.path.map(String).join(".") || "(body)",
        message: issue.message,
      })),
    };
  }
  const data = result.data;
  if ("items" in data) return { ok: true, batch: true, traceId: data.trace_id, items: data.items };
  return {
    ok: true,
    batch: false,
    traceId: data.trace_id,
    items: [{ action: data.action, input: data.input }],
  };
}

async function readBody(
  request: Request,
): Promise<{ ok: true; body: unknown } | { ok: false; status: number; error: string }> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return { ok: false, status: 413, error: "The body is too large." };
  let text: string;
  try {
    text = await request.text();
  } catch {
    return { ok: false, status: 400, error: "The body could not be read." };
  }
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: "The body is too large." };
  }
  try {
    const body: unknown = JSON.parse(text);
    if (body === null || typeof body !== "object" || Array.isArray(body)) throw new Error();
    return { ok: true, body };
  } catch {
    return { ok: false, status: 400, error: "Body must be a JSON object." };
  }
}

/**
 * The token's claims, NOT verified: used only to refuse a token that isn't a user's before it goes
 * anywhere. PostgREST verifies the signature and expiry on every call.
 */
export function unverifiedClaims(jwt: string): { role?: unknown } | null {
  const parts = jwt.split(".");
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const claims: unknown = JSON.parse(
      new TextDecoder().decode(Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))),
    );
    return claims !== null && typeof claims === "object" ? (claims as { role?: unknown }) : null;
  } catch {
    return null;
  }
}

function json(
  body: unknown,
  status: number,
  origin: OriginDecision,
  traceId: string,
  extra: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-trace-id": traceId,
      ...adminCorsHeaders(origin),
      ...extra,
    },
  });
}

function newUuid(): string {
  return crypto.randomUUID();
}
