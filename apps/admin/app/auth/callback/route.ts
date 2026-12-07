import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { classifyAuthError, errorCode } from "../../../lib/auth/errors";
import { requestLogger, serverClient } from "../../../lib/auth/server";
import { safeNext, withNext } from "../../../lib/routes";

// Where emailed links and Google come back, as `?code=`: PKCE (the default email templates, and
// Google). The verifier is in the cookies of the browser that asked for the link, so a link opened
// in another browser fails here, as "expired". That is also why no other shape is accepted: a token
// hash in the URL isn't tied to any browser, so a link made for someone else's account could sign
// this browser into it.
// A session made here is aal1, so the next stop is always the TOTP step.
// Auth's own refusals arrive as `?error=…&error_code=…`.

const EXPIRED = new Set([
  "otp_expired",
  "flow_state_expired",
  "flow_state_not_found",
  "bad_code_verifier",
]);

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNext(params.get("next"));
  const log = await requestLogger();

  const authErrorCode = params.get("error_code");
  const authError = params.get("error");
  if (authErrorCode || authError) {
    // From the URL, so anyone can write it: only a plain code reaches the log.
    log("info", "auth_callback_refused", { code: errorCode({ code: authErrorCode ?? authError }) });
    if (authErrorCode && EXPIRED.has(authErrorCode)) redirect("/link-expired");
    // Leaving Google's screen without choosing an account comes back as access_denied, no code.
    if (authError === "access_denied" && !authErrorCode) redirect(withNext("/sign-in", next));
    redirect("/link-expired");
  }

  const code = params.get("code");
  if (!code) return redirect("/link-expired");
  const supabase = await serverClient();
  const { error: failure } = await supabase.auth.exchangeCodeForSession(code);
  if (failure) {
    log("info", "auth_callback_failed", { code: errorCode(failure) });
    const kind = classifyAuthError(failure);
    redirect(
      kind === "rate_limited"
        ? "/too-many-attempts"
        : kind === "unavailable"
          ? "/went-wrong"
          : "/link-expired",
    );
  }
  log("info", "auth_callback_signed_in");
  redirect(withNext("/sign-in/verify", next));
}
