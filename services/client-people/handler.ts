// client-people's request handling, free of Deno so it is unit tested in Node (index.ts is the shell).
//
// Order, for every request:
//   1. CORS (exact admin origins), POST only, a bearer token whose (unverified) role claim is
//      `authenticated`; then Zod on the action and its input;
//   2. THE GATE AND THE CHANGE: the RPC, under the caller's own JWT. PostgREST verifies the token, and
//      the database lets in only staff who may change clients, at aal2; it checks the client, the
//      person and the plan's seats, saves, and writes the history. Until it answers, no email is sent
//      and the service-role key isn't touched;
//   3. the email. Somebody without an account: Auth's invitation makes it, and the RPC is asked again.
// Nothing is retried. When one half is done and the other isn't, the answer says which.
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
import type { ClientPeopleFunctions } from "../../packages/engine-core/src/database.types.ts";
import { parseRequest, type ClientPeopleRequest } from "./actions.ts";
import type { Emails, Sent } from "./email.ts";

export const MAX_BODY_BYTES = 4 * 1024;
export const RPC_TIMEOUT_MS = 10_000;
const TRACE_ID = /^[A-Za-z0-9-]{8,64}$/;

export const TIMEOUT_ERROR =
  "The database did not answer in time. The person may or may not be on the client: check before trying again.";
export const UNREACHABLE_ERROR = "The database could not be reached. Try again shortly.";
/** The person is saved and the email isn't sent, or the other way round. */
export const NO_EMAIL = "They are on the client now, but the email was not sent:";
export const NOT_SAVED = "The email was sent, but they are not on the client yet:";

export interface ClientPeopleDeps {
  supabaseUrl: string;
  /** The publishable (anon) key: PostgREST's `apikey`, sent with the caller's own JWT. */
  anonKey: string;
  allowedOrigins: readonly string[];
  fetch: typeof fetch;
  /** A factory, so what holds the service-role key is built only after the database said yes. */
  emails: () => Emails;
  log: Logger;
  timeoutMs?: number;
  newTraceId?: () => string;
  now?: () => number;
}

type RpcName = keyof ClientPeopleFunctions;
type Failure = { ok: false; status: number; error: string };
type Step<T> = { ok: true; data: T } | Failure;
type Rpc = <N extends RpcName>(
  name: N,
  args: ClientPeopleFunctions[N]["Args"],
) => Promise<Step<ClientPeopleFunctions[N]["Returns"]>>;
type Email = "invitation" | "sign_in_link";
interface Done {
  user_id: string;
  sent: Email;
}

export async function handle(request: Request, deps: ClientPeopleDeps): Promise<Response> {
  const now = deps.now ?? Date.now;
  const started = now();
  const origin = decideOrigin(request.headers.get("origin"), deps.allowedOrigins);
  const headerTrace = request.headers.get("x-trace-id")?.trim() ?? "";
  let traceId = TRACE_ID.test(headerTrace)
    ? headerTrace
    : (deps.newTraceId ?? (() => crypto.randomUUID()))();
  let ids: Record<string, string> = {};
  const answer = (
    outcome: string,
    status: number,
    body: Record<string, unknown>,
    extra?: Record<string, string>,
  ) => {
    deps.log(status >= 500 ? "error" : status >= 400 ? "warn" : "info", "client_people_request", {
      trace_id: traceId,
      ...ids,
      outcome,
      status,
      ms: now() - started,
    });
    return json({ ...body, trace_id: traceId }, status, origin, traceId, extra);
  };

  if (origin.kind === "refused")
    return answer("origin_refused", 403, { error: "This origin may not call this function." });
  if (request.method === "OPTIONS" && origin.kind === "allowed")
    return adminPreflightResponse(origin);
  if (request.method !== "POST")
    return answer("not_post", 405, { error: "Use POST." }, { allow: "POST" });

  const jwt = bearerToken(request.headers.get("authorization"));
  const claims = jwt ? unverifiedClaims(jwt) : null;
  if (!jwt || !claims) return answer("no_token", 401, { error: "Sign in required." });
  // Only a signed-in user's token goes on: never a service-role or anon token, whoever holds it.
  if (claims.role !== "authenticated")
    return answer("not_a_user_token", 401, { error: SIGN_IN_AGAIN });

  const body = await readBody(request);
  if (!body.ok) return answer("bad_body", body.status, { error: body.error });
  const parsed = parseRequest(body.data);
  if (!parsed.ok)
    return answer("invalid", 400, { error: "The request is not valid.", fields: parsed.issues });
  const req = parsed.request;
  if (req.trace_id) traceId = req.trace_id;
  ids = { action: req.action, organisation_id: req.input.organisation_id };

  const result = await run(req, rpcFor(deps, jwt, traceId), {
    traceId,
    send: async (kind, email) => {
      const at = now();
      const client = deps.emails();
      const sent = await (kind === "invitation"
        ? client.invitation(email)
        : client.signInLink(email));
      deps.log(sent.ok ? "info" : sent.status >= 500 ? "error" : "warn", "client_people_step", {
        trace_id: traceId,
        step: kind,
        outcome: sent.ok ? "done" : "refused",
        status: sent.ok ? 200 : sent.status,
        ...(!sent.ok && sent.code ? { code: sent.code } : {}),
        ms: now() - at,
      });
      return sent;
    },
  });
  if (!result.ok)
    return answer(
      "failed",
      result.status,
      { action: req.action, error: result.error },
      result.status === 429 ? { "retry-after": "60" } : undefined,
    );
  ids = { ...ids, user_id: result.data.user_id };
  return answer("done", 200, { action: req.action, data: result.data });
}

interface Tools {
  traceId: string;
  send: (kind: Email, email: string) => Promise<Sent>;
}

async function run(req: ClientPeopleRequest, rpc: Rpc, tools: Tools): Promise<Step<Done>> {
  if (req.action === "resend") {
    const who = await rpc("client_people_resend", {
      p_org_id: req.input.organisation_id,
      p_user_id: req.input.user_id,
      p_trace_id: tools.traceId,
    });
    if (!who.ok) return who;
    const sent = await write(tools, who.data.email, who.data.arrived);
    // The address stays here: it is not sent back or logged.
    return sent.ok ? { ok: true, data: { user_id: req.input.user_id, sent: sent.data } } : sent;
  }

  const { email, role } = req.input;
  const args = {
    p_org_id: req.input.organisation_id,
    p_email: email,
    p_role: role,
    p_trace_id: tools.traceId,
  };
  const first = await rpc("client_people_invite", args);
  if (!first.ok) return first;
  if (first.data.result === "invited") {
    const sent = await write(tools, email, first.data.arrived);
    return sent.ok
      ? { ok: true, data: { user_id: first.data.user_id, sent: sent.data } }
      : { ...sent, error: `${NO_EMAIL} ${ended(sent.error)} Send it again.` };
  }
  // Nobody has this address yet: the invitation makes the account, then they are put on the client.
  const sent = await tools.send("invitation", email);
  if (!sent.ok) return { ok: false, status: sent.status, error: sent.error };
  const second = await rpc("client_people_invite", args);
  if (second.ok && second.data.result === "invited")
    return { ok: true, data: { user_id: second.data.user_id, sent: "invitation" } };
  const why = second.ok ? { status: 500, error: GENERIC_ERROR } : second;
  return {
    ok: false,
    status: why.status,
    error: `${NOT_SAVED} ${ended(why.error)} Invite them again.`,
  };
}

/** The database's sentences have no full stop. */
const ended = (sentence: string) => sentence.replace(/\.?$/, ".");

/** A sign-in link for somebody whose account works; an invitation, again, for somebody who never came. */
async function write(tools: Tools, email: string, arrived: boolean): Promise<Step<Email>> {
  if (!arrived) {
    const sent = await tools.send("invitation", email);
    if (sent.ok) return { ok: true, data: "invitation" };
    // They confirmed their address in between.
    if (sent.status !== 409) return { ok: false, status: sent.status, error: sent.error };
  }
  const sent = await tools.send("sign_in_link", email);
  return sent.ok
    ? { ok: true, data: "sign_in_link" }
    : { ok: false, status: sent.status, error: sent.error };
}

/** An RPC under the CALLER's JWT, with the publishable key. Never the service-role key. */
function rpcFor(deps: ClientPeopleDeps, jwt: string, traceId: string): Rpc {
  return async (name, args) => {
    const now = deps.now ?? Date.now;
    const started = now();
    const step = (outcome: string, status: number, code?: string) =>
      deps.log(status >= 500 ? "error" : status >= 400 ? "warn" : "info", "client_people_step", {
        trace_id: traceId,
        step: name,
        outcome,
        status,
        ...(code ? { code } : {}),
        ms: now() - started,
      });
    let response: Response;
    let body: unknown;
    try {
      response = await deps.fetch(`${deps.supabaseUrl.replace(/\/+$/, "")}/rest/v1/rpc/${name}`, {
        method: "POST",
        headers: {
          apikey: deps.anonKey,
          authorization: `Bearer ${jwt}`,
          "content-type": "application/json",
          accept: "application/json",
          "x-trace-id": traceId,
        },
        body: JSON.stringify(args),
        signal: AbortSignal.timeout(deps.timeoutMs ?? RPC_TIMEOUT_MS),
      });
      const text = await response.text();
      body = text ? JSON.parse(text) : null;
    } catch (error) {
      if (error instanceof SyntaxError) {
        step("not_json", 502);
        return { ok: false, status: 502, error: GENERIC_ERROR };
      }
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      step(timedOut ? "timeout" : "unreachable", timedOut ? 504 : 502);
      return timedOut
        ? { ok: false, status: 504, error: TIMEOUT_ERROR }
        : { ok: false, status: 502, error: UNREACHABLE_ERROR };
    }
    if (response.ok && body !== null && typeof body === "object") {
      step("done", 200);
      return { ok: true, data: body as never };
    }
    const mapped = response.ok
      ? { status: 500, error: GENERIC_ERROR }
      : mapRpcError(response.status, body);
    const code = (body as { code?: unknown } | null)?.code;
    step("refused", mapped.status, typeof code === "string" ? code.slice(0, 16) : undefined);
    return { ok: false, ...mapped };
  };
}

async function readBody(request: Request): Promise<Step<object>> {
  const tooLarge = { ok: false, status: 413, error: "The body is too large." } as const;
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) return tooLarge;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return tooLarge;
    const body: unknown = JSON.parse(text);
    if (body !== null && typeof body === "object" && !Array.isArray(body))
      return { ok: true, data: body };
  } catch {
    return { ok: false, status: 400, error: "Body must be a JSON object." };
  }
  return { ok: false, status: 400, error: "Body must be a JSON object." };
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
