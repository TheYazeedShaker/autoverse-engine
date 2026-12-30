// The two emails, sent by Supabase Auth with the service role, which is used for nothing else: an
// invitation, which makes the account of somebody new, or a sign-in link for somebody whose account
// works. Each call has a 10 s timeout and is never retried. Auth's own text never leaves this file,
// and neither does the key, except in the two headers.
import {
  AUTH_ERRORS,
  AUTH_TIMEOUT_MS,
  authAdmin,
  mapInviteError,
  type AuthAdminDeps,
  type AuthFailure,
} from "../staff-admin/auth-admin.ts";

export type Sent = { ok: true } | AuthFailure;
export interface Emails {
  invitation(email: string): Promise<Sent>;
  signInLink(email: string): Promise<Sent>;
}

export function emails(deps: AuthAdminDeps & { redirectTo: string }): Emails {
  const auth = authAdmin(deps);
  return {
    async invitation(email) {
      const sent = await auth.invite(email, deps.redirectTo);
      return sent.ok ? { ok: true } : sent;
    },
    async signInLink(email) {
      const url = `${deps.supabaseUrl.replace(/\/+$/, "")}/auth/v1/otp?redirect_to=${encodeURIComponent(deps.redirectTo)}`;
      let response: Response;
      try {
        response = await deps.fetch(url, {
          method: "POST",
          headers: {
            apikey: deps.serviceKey,
            authorization: `Bearer ${deps.serviceKey}`,
            "content-type": "application/json",
            accept: "application/json",
          },
          // create_user: false, so this can never make an account.
          body: JSON.stringify({ email, create_user: false }),
          signal: AbortSignal.timeout(deps.timeoutMs ?? AUTH_TIMEOUT_MS),
        });
      } catch (error) {
        return error instanceof Error && error.name === "TimeoutError"
          ? { ok: false, status: 504, error: AUTH_ERRORS.timeout, code: "timeout" }
          : { ok: false, status: 502, error: AUTH_ERRORS.unreachable, code: "unreachable" };
      }
      if (response.ok) return { ok: true };
      let code: string | undefined;
      try {
        const body = (await response.json()) as { error_code?: unknown } | null;
        if (typeof body?.error_code === "string" && /^[a-z0-9_]{1,64}$/i.test(body.error_code))
          code = body.error_code;
      } catch {
        code = undefined; // no JSON: the status alone decides
      }
      return mapInviteError(response.status, code);
    },
  };
}
