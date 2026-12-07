import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseConfig } from "./lib/auth/config";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "./lib/flags";
import { logger, TRACE_HEADER, traceIdFrom } from "./lib/log";
import { isPublicPath, withNext } from "./lib/routes";

// Runs before every page and auth route of the admin:
//   1. the kill path: the admin_portal flag, evaluated server-side, default off. Off (or PostHog
//      unreachable, or no key), every route answers 404: sign-in included;
//   2. Supabase SSR's session refresh: getClaims() verifies the access token and, through the
//      session it reads, refreshes an expired one, writing the new cookies on this response. This is
//      the only refresh there is: on requests, never on a timer;
//   3. for staff pages: no session goes to sign-in, a session below aal2 to the TOTP step. The page
//      itself then runs the full guard (requireStaff: profile, active, area), so this is never the
//      only check (a proxy can be bypassed; the page can't).

export async function proxy(request: NextRequest) {
  const traceId = traceIdFrom(request.headers);
  const log = logger("admin", traceId);
  const enabled = await isFlagEnabled(
    FLAGS.adminPortal,
    ADMIN_DISTINCT_ID,
    undefined,
    undefined,
    traceId,
  );
  if (!enabled) return new NextResponse(null, { status: 404 });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(TRACE_HEADER, traceId);
  const pass = () => NextResponse.next({ request: { headers: requestHeaders } });
  let response = pass();

  const config = supabaseConfig();
  if (!config) {
    log("error", "admin_not_configured");
    return NextResponse.redirect(new URL("/went-wrong", request.url));
  }

  const supabase = createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        // The refreshed session goes both ways: to the page rendering this request, and back to
        // the browser.
        for (const { name, value } of toSet) request.cookies.set(name, value);
        requestHeaders.set("cookie", request.cookies.toString());
        response = pass();
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
      },
    },
    auth: { autoRefreshToken: false, detectSessionInUrl: false },
  });

  const path = request.nextUrl.pathname;
  const { data, error } = await supabase.auth.getClaims();
  if (isPublicPath(path)) return withTrace(response, traceId);

  if (error && isAuthRetryableFetchError(error)) {
    // Auth is unreachable: not a sign-out. The page's own guard decides (and fails closed).
    log("warn", "proxy_claims_unreachable", { path });
    return withTrace(response, traceId);
  }
  const claims = data?.claims;
  const target =
    !claims || typeof claims.sub !== "string"
      ? withNext("/sign-in", path)
      : claims.aal !== "aal2"
        ? withNext("/sign-in/verify", path)
        : null;
  if (!target) return withTrace(response, traceId);
  const redirect = NextResponse.redirect(new URL(target, request.url));
  // Keep any cookies the refresh wrote (or cleared) on the way to sign-in.
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  return withTrace(redirect, traceId);
}

function withTrace(response: NextResponse, traceId: string): NextResponse {
  response.headers.set("x-trace-id", traceId);
  return response;
}

export const config = {
  // Everything except Next's own assets and files with an extension (none of which hold data).
  matcher: ["/((?!_next/static|_next/image|.*\\..*).*)"],
};
