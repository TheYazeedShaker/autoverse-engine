// The Auth admin calls, the only work staff-admin does with the service role: send an invite (also
// how an invite is sent again), list a user's MFA factors, delete one. Each call has a 10 s timeout
// and is never retried. Auth's own error text never leaves this file: each failure becomes one of
// the sentences below. The key is sent to Auth in two headers and nowhere else; it is never logged.

export const AUTH_TIMEOUT_MS = 10_000;

export const AUTH_ERRORS = {
  alreadyRegistered:
    "This email already has an account. If they haven't signed in yet, use resend instead.",
  alreadyAccepted: "This person has already accepted the invite.",
  emailRefused: "The sign-in service refused this email address.",
  tooManyEmails: "Too many emails have been sent. Try again later.",
  noSuchUser: "This person was not found in the sign-in service.",
  failed: "The sign-in service did not do this. Try again shortly.",
  timeout:
    "The sign-in service did not answer in time. It may or may not have done this: check before trying again.",
  unreachable: "The sign-in service could not be reached. Try again shortly.",
} as const;

export type AuthFailure = { ok: false; status: number; error: string; code?: string };
export type AuthResult<T> = { ok: true; data: T } | AuthFailure;

export interface Factor {
  id: string;
  factor_type: string;
}

export interface AuthAdmin {
  invite(email: string, redirectTo: string): Promise<AuthResult<{ userId: string }>>;
  listFactors(userId: string): Promise<AuthResult<Factor[]>>;
  deleteFactor(userId: string, factorId: string): Promise<AuthResult<null>>;
}

export interface AuthAdminDeps {
  supabaseUrl: string;
  /** SUPABASE_SERVICE_ROLE_KEY. Read only inside this function; never logged or returned. */
  serviceKey: string;
  fetch: typeof fetch;
  timeoutMs?: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function authAdmin(deps: AuthAdminDeps): AuthAdmin {
  const base = `${deps.supabaseUrl.replace(/\/+$/, "")}/auth/v1`;
  const headers = {
    apikey: deps.serviceKey,
    authorization: `Bearer ${deps.serviceKey}`,
    "content-type": "application/json",
    accept: "application/json",
  };

  async function call(
    method: string,
    url: string,
    body?: unknown,
  ): Promise<{ ok: true; status: number; json: unknown } | AuthFailure> {
    let response: Response;
    try {
      response = await deps.fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(deps.timeoutMs ?? AUTH_TIMEOUT_MS),
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      return timedOut
        ? { ok: false, status: 504, error: AUTH_ERRORS.timeout, code: "timeout" }
        : { ok: false, status: 502, error: AUTH_ERRORS.unreachable, code: "unreachable" };
    }
    let json: unknown = null;
    try {
      const text = await response.text();
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (response.ok) return { ok: true, status: response.status, json };
    return { ok: false, status: response.status, error: "", code: errorCode(json) };
  }

  return {
    async invite(email, redirectTo) {
      const url = `${base}/invite?redirect_to=${encodeURIComponent(redirectTo)}`;
      const result = await call("POST", url, { email });
      if (!result.ok) return result.error ? result : mapInviteError(result.status, result.code);
      const id = (result.json as { id?: unknown } | null)?.id;
      if (typeof id !== "string" || !UUID.test(id)) {
        return { ok: false, status: 502, error: AUTH_ERRORS.failed, code: "no_user_id" };
      }
      return { ok: true, data: { userId: id } };
    },

    async listFactors(userId) {
      const result = await call("GET", `${base}/admin/users/${encodeURIComponent(userId)}/factors`);
      if (!result.ok) return result.error ? result : mapUserError(result.status, result.code);
      const list = Array.isArray(result.json) ? result.json : [];
      const factors: Factor[] = [];
      for (const item of list) {
        const f = item as { id?: unknown; factor_type?: unknown };
        if (typeof f.id === "string" && UUID.test(f.id) && typeof f.factor_type === "string") {
          factors.push({ id: f.id, factor_type: f.factor_type });
        }
      }
      return { ok: true, data: factors };
    },

    async deleteFactor(userId, factorId) {
      const url = `${base}/admin/users/${encodeURIComponent(userId)}/factors/${encodeURIComponent(factorId)}`;
      const result = await call("DELETE", url);
      if (!result.ok) return result.error ? result : mapUserError(result.status, result.code);
      return { ok: true, data: null };
    },
  };
}

/** Auth's machine-readable error code (`error_code`, or a string `code`), capped; never its text. */
function errorCode(body: unknown): string | undefined {
  if (body === null || typeof body !== "object") return undefined;
  const record = body as Record<string, unknown>;
  const code =
    typeof record.error_code === "string"
      ? record.error_code
      : typeof record.code === "string"
        ? record.code
        : undefined;
  return code && /^[a-z0-9_]{1,64}$/i.test(code) ? code : undefined;
}

export function mapInviteError(status: number, code: string | undefined): AuthFailure {
  if (code === "email_exists" || code === "user_already_exists") {
    return { ok: false, status: 409, error: AUTH_ERRORS.alreadyRegistered, code };
  }
  if (
    status === 429 ||
    code === "over_email_send_rate_limit" ||
    code === "over_request_rate_limit"
  ) {
    return { ok: false, status: 429, error: AUTH_ERRORS.tooManyEmails, code };
  }
  if (
    code === "email_address_invalid" ||
    code === "email_address_not_authorized" ||
    code === "validation_failed"
  ) {
    return { ok: false, status: 400, error: AUTH_ERRORS.emailRefused, code };
  }
  return { ok: false, status: 502, error: AUTH_ERRORS.failed, code: code ?? `http_${status}` };
}

function mapUserError(status: number, code: string | undefined): AuthFailure {
  if (status === 404 || code === "user_not_found") {
    return { ok: false, status: 404, error: AUTH_ERRORS.noSuchUser, code: code ?? "http_404" };
  }
  return { ok: false, status: 502, error: AUTH_ERRORS.failed, code: code ?? `http_${status}` };
}
