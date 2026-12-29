// staff-admin's request handling, free of Deno so it is unit tested in Node. index.ts is the thin
// Deno shell that reads the env and calls handle().
//
// Order, for every request:
//   1. CORS (exact admin origins), POST only, a bearer token whose (unverified) role claim is
//      `authenticated`: anything else is refused before any call;
//   2. THE GATE: public.staff_admin_caller() under the caller's own JWT. PostgREST verifies the
//      token; the database answers with the caller's id only for an active superadmin at aal2
//      (app_auth.require_superadmin). Until it answers, nothing else happens: no validation answer,
//      no RPC, no Auth call, no use of the service-role key;
//   3. Zod on the action and its input; an action on your own account is refused here too;
//   4. the action: the RPCs under the caller's JWT (each checks superadmin again, writes the audit
//      row with the caller as actor, and changes the profile), and, only where Auth must act, the
//      Auth admin API with the service role.
// Writes are never retried. A timeout is reported as unknown (it may have landed).
import {
  adminCorsHeaders,
  adminPreflightResponse,
  decideOrigin,
  type OriginDecision,
} from "../shared/admin-cors.ts";
import { bearerToken } from "../shared/auth.ts";
import type { Logger } from "../shared/log.ts";
import { GENERIC_ERROR, SIGN_IN_AGAIN, mapRpcError } from "../shared/rpc-errors.ts";
import { unverifiedClaims } from "../shared/unverified-claims.ts";
import type {
  StaffAdminApplyAction,
  StaffAdminFunctions,
} from "../../packages/engine-core/src/database.types.ts";
import { parseRequest, type ActionName, type Inputs } from "./actions.ts";
import type { AuthAdmin, AuthFailure } from "./auth-admin.ts";

export const MAX_BODY_BYTES = 16 * 1024;
export const RPC_TIMEOUT_MS = 10_000;
const TRACE_ID = /^[A-Za-z0-9-]{8,64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const TIMEOUT_ERROR =
  "The database did not answer in time. The change may or may not have been saved: check before trying again.";
export const UNREACHABLE_ERROR = "The database could not be reached. Try again shortly.";
export const SELF_ERROR = "You can't do this to your own account.";

export interface StaffAdminDeps {
  supabaseUrl: string;
  /** The publishable (anon) key: PostgREST's `apikey`, sent with the caller's own JWT. */
  anonKey: string;
  allowedOrigins: readonly string[];
  /** Where the invite email's link lands: the admin's set-password page (STAFF_INVITE_REDIRECT). */
  inviteRedirect: string;
  fetch: typeof fetch;
  /**
   * The Auth admin client, holding the service-role key. A factory, so it is built only after the
   * gate has passed, and a refused request never even creates it.
   */
  authAdmin: () => AuthAdmin;
  log: Logger;
  timeoutMs?: number;
  newTraceId?: () => string;
  now?: () => number;
}

type RpcName = keyof StaffAdminFunctions;
type Failure = { ok: false; status: number; error: string };
type Step<T> = { ok: true; data: T } | Failure;

interface Context {
  deps: StaffAdminDeps;
  jwt: string;
  traceId: string;
  action: ActionName | "gate";
}

export async function handle(request: Request, deps: StaffAdminDeps): Promise<Response> {
  const now = deps.now ?? Date.now;
  const started = now();
  const origin = decideOrigin(request.headers.get("origin"), deps.allowedOrigins);
  const headerTrace = request.headers.get("x-trace-id")?.trim() ?? "";
  let traceId = TRACE_ID.test(headerTrace) ? headerTrace : (deps.newTraceId ?? newUuid)();
  let action: ActionName | undefined = undefined;
  let targetId: string | undefined;
  const reply = (body: Record<string, unknown>, status: number, extra?: Record<string, string>) =>
    json({ ...body, trace_id: traceId }, status, origin, traceId, extra);
  const finish = (outcome: string, status: number) =>
    deps.log(status >= 500 ? "error" : status >= 400 ? "warn" : "info", "staff_admin_request", {
      trace_id: traceId,
      ...(action ? { action } : {}),
      ...(targetId ? { user_id: targetId } : {}),
      outcome,
      status,
      ms: now() - started,
    });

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
  // Only a signed-in user's token goes on: never a service-role or anon token, whoever holds it.
  if (claims.role !== "authenticated") {
    finish("not_a_user_token", 401);
    return reply({ error: SIGN_IN_AGAIN }, 401);
  }

  const parsedBody = await readBody(request);
  if (!parsedBody.ok) {
    finish("bad_body", parsedBody.status);
    return reply({ error: parsedBody.error }, parsedBody.status);
  }
  const bodyTrace = (parsedBody.body as { trace_id?: unknown }).trace_id;
  if (typeof bodyTrace === "string" && TRACE_ID.test(bodyTrace)) traceId = bodyTrace;

  // 2. The gate: the database decides, from the verified token, before anything else.
  const gate = await rpc({ deps, jwt, traceId, action: "gate" }, "staff_admin_caller", {});
  if (!gate.ok) {
    finish("not_superadmin", gate.status);
    return reply({ error: gate.error }, gate.status);
  }
  const callerId = typeof gate.data === "string" && UUID.test(gate.data) ? gate.data : null;
  if (!callerId) {
    finish("gate_unexpected", 500);
    return reply({ error: GENERIC_ERROR }, 500);
  }

  // 3. The action and its input.
  const parsed = parseRequest(parsedBody.body);
  if (!parsed.ok) {
    finish("invalid", 400);
    return reply({ error: "The request is not valid.", fields: parsed.issues }, 400);
  }
  const req = parsed.request;
  action = req.action;
  if (req.action !== "invite") {
    targetId = req.input.user_id;
    if (targetId.toLowerCase() === callerId.toLowerCase()) {
      finish("self_refused", 409);
      return reply({ action, error: SELF_ERROR }, 409);
    }
  }

  // 4. The action.
  const ctx: Context = { deps, jwt, traceId, action };
  let result: Step<Record<string, unknown>>;
  switch (req.action) {
    case "invite":
      result = await invite(ctx, req.input);
      if (result.ok && typeof result.data.user_id === "string") targetId = result.data.user_id;
      break;
    case "resend":
      result = await resend(ctx, req.input);
      break;
    case "switch_off":
    case "switch_on":
      result = await apply(ctx, req.action, req.input.user_id);
      break;
    case "reset_totp":
      result = await resetTotp(ctx, req.input);
      break;
    case "change_role":
      result = await changeRole(ctx, req.input);
      break;
  }
  if (!result.ok) {
    finish("failed", result.status);
    return reply(
      { action, error: result.error },
      result.status,
      result.status === 429 ? { "retry-after": "60" } : undefined,
    );
  }
  finish("done", 200);
  return reply({ action, data: result.data }, 200);
}

// ---- the actions ----

async function invite(
  ctx: Context,
  input: Inputs["invite"],
): Promise<Step<Record<string, unknown>>> {
  const auth = ctx.deps.authAdmin();
  const sent = await authStep(ctx, "auth_invite", () =>
    auth.invite(input.email, ctx.deps.inviteRedirect),
  );
  if (!sent.ok) return sent;
  const userId = sent.data.userId;
  const saved = await rpc(ctx, "staff_admin_invite", {
    p_user_id: userId,
    p_role: input.role,
    p_display_name: input.display_name ?? null,
    p_trace_id: ctx.traceId,
  });
  if (!saved.ok) {
    // The email is out; the role is not. Inviting again resends to the same pending account.
    return {
      ok: false,
      status: saved.status,
      error: `The invite email was sent, but the staff role was not saved: ${saved.error}`,
    };
  }
  return { ok: true, data: pick(saved.data, ["user_id", "role", "active"]) };
}

async function resend(
  ctx: Context,
  input: Inputs["resend"],
): Promise<Step<Record<string, unknown>>> {
  const checked = await rpc(ctx, "staff_admin_apply", {
    p_action: "resend",
    p_user_id: input.user_id,
    p_trace_id: ctx.traceId,
  });
  if (!checked.ok) return checked;
  const email = (checked.data as { email?: unknown } | null)?.email;
  if (typeof email !== "string" || email.length === 0) {
    return { ok: false, status: 500, error: GENERIC_ERROR };
  }
  const auth = ctx.deps.authAdmin();
  const sent = await authStep(ctx, "auth_invite", () =>
    auth.invite(email, ctx.deps.inviteRedirect),
  );
  if (!sent.ok) {
    // An account that exists and is confirmed has accepted the invite: say so in this action's words.
    return sent.status === 409
      ? { ok: false, status: 409, error: "This person has already accepted the invite." }
      : sent;
  }
  // The email stays here: it is not sent back or logged.
  return { ok: true, data: { user_id: input.user_id, sent: true } };
}

async function apply(
  ctx: Context,
  action: StaffAdminApplyAction,
  userId: string,
): Promise<Step<Record<string, unknown>>> {
  const done = await rpc(ctx, "staff_admin_apply", {
    p_action: action,
    p_user_id: userId,
    p_trace_id: ctx.traceId,
  });
  if (!done.ok) return done;
  return {
    ok: true,
    data: pick(done.data, ["user_id", "role", "active", "sessions_revoked"]),
  };
}

async function changeRole(
  ctx: Context,
  input: Inputs["change_role"],
): Promise<Step<Record<string, unknown>>> {
  const done = await rpc(ctx, "staff_admin_change_role", {
    p_user_id: input.user_id,
    p_role: input.role,
    p_trace_id: ctx.traceId,
  });
  if (!done.ok) return done;
  return { ok: true, data: pick(done.data, ["user_id", "role", "previous_role", "active"]) };
}

async function resetTotp(
  ctx: Context,
  input: Inputs["reset_totp"],
): Promise<Step<Record<string, unknown>>> {
  // The checks and the audit row first (nothing is done to an account the database refuses).
  const checked = await rpc(ctx, "staff_admin_apply", {
    p_action: "reset_totp",
    p_user_id: input.user_id,
    p_trace_id: ctx.traceId,
  });
  if (!checked.ok) return checked;
  const auth = ctx.deps.authAdmin();
  const listed = await authStep(ctx, "auth_list_factors", () => auth.listFactors(input.user_id));
  if (!listed.ok) return listed;
  let removed = 0;
  for (const factor of listed.data.filter((f) => f.factor_type === "totp")) {
    const deleted = await authStep(ctx, "auth_delete_factor", () =>
      auth.deleteFactor(input.user_id, factor.id),
    );
    if (!deleted.ok) {
      return {
        ok: false,
        status: deleted.status,
        error: `${deleted.error} The two-step reset is incomplete: run it again.`,
      };
    }
    removed += 1;
  }
  // Then signed out everywhere, so no session made with the old factor lives on.
  const signedOut = await rpc(ctx, "staff_admin_apply", {
    p_action: "sign_out",
    p_user_id: input.user_id,
    p_trace_id: ctx.traceId,
  });
  if (!signedOut.ok) {
    return {
      ok: false,
      status: signedOut.status,
      error: `The two-step factors were removed, but signing the person out failed: ${signedOut.error} Run it again.`,
    };
  }
  return {
    ok: true,
    data: {
      user_id: input.user_id,
      factors_removed: removed,
      sessions_revoked: (signedOut.data as { sessions_revoked?: unknown } | null)?.sessions_revoked,
    },
  };
}

// ---- the two kinds of call ----

/** An RPC under the CALLER's JWT, with the publishable key. Never the service-role key. */
async function rpc<N extends RpcName>(
  ctx: Context,
  name: N,
  args: StaffAdminFunctions[N]["Args"],
): Promise<Step<unknown>> {
  const { deps } = ctx;
  const now = deps.now ?? Date.now;
  const started = now();
  const logStep = (outcome: string, status: number, code?: string) =>
    deps.log(status >= 500 ? "error" : status >= 400 ? "warn" : "info", "staff_admin_step", {
      trace_id: ctx.traceId,
      action: ctx.action,
      step: name,
      outcome,
      status,
      ...(code ? { code } : {}),
      ms: now() - started,
    });
  let response: Response;
  try {
    response = await deps.fetch(`${deps.supabaseUrl.replace(/\/+$/, "")}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: deps.anonKey,
        authorization: `Bearer ${ctx.jwt}`,
        "content-type": "application/json",
        accept: "application/json",
        "x-trace-id": ctx.traceId,
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(deps.timeoutMs ?? RPC_TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logStep(timedOut ? "timeout" : "unreachable", timedOut ? 504 : 502);
    return timedOut
      ? { ok: false, status: 504, error: TIMEOUT_ERROR }
      : { ok: false, status: 502, error: UNREACHABLE_ERROR };
  }
  let body: unknown = null;
  try {
    const text = await response.text();
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (response.ok) {
    logStep("done", 200);
    return { ok: true, data: body };
  }
  const mapped = mapRpcError(response.status, body);
  const code =
    body && typeof body === "object" && typeof (body as { code?: unknown }).code === "string"
      ? String((body as { code: string }).code).slice(0, 16)
      : undefined;
  logStep("refused", mapped.status, code);
  return { ok: false, status: mapped.status, error: mapped.error };
}

/** An Auth admin call (service role). Logged with its step, outcome and Auth's code only. */
async function authStep<T>(
  ctx: Context,
  step: string,
  run: () => Promise<{ ok: true; data: T } | AuthFailure>,
): Promise<Step<T>> {
  const now = ctx.deps.now ?? Date.now;
  const started = now();
  const result = await run();
  ctx.deps.log(result.ok ? "info" : result.status >= 500 ? "error" : "warn", "staff_admin_step", {
    trace_id: ctx.traceId,
    action: ctx.action,
    step,
    outcome: result.ok ? "done" : "refused",
    status: result.ok ? 200 : result.status,
    ...(!result.ok && result.code ? { code: result.code } : {}),
    ms: now() - started,
  });
  return result.ok ? result : { ok: false, status: result.status, error: result.error };
}

// ---- helpers ----

function pick(data: unknown, keys: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (data === null || typeof data !== "object") return out;
  for (const key of keys) {
    if (key in data) out[key] = (data as Record<string, unknown>)[key];
  }
  return out;
}

async function readBody(
  request: Request,
): Promise<{ ok: true; body: object } | { ok: false; status: number; error: string }> {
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
