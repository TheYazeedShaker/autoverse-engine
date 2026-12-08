import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { sessionCookieOptions, supabaseConfig, timedFetch } from "./lib/auth/config";
import { errorCode } from "./lib/auth/errors";
import { contentSecurityPolicy, newNonce } from "./lib/csp";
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
//      only check (a proxy can be bypassed; the page can't);
//   4. the page's Content-Security-Policy, with a nonce made for this request (lib/csp.ts).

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

  const path = request.nextUrl.pathname;
  const config = supabaseConfig();
  // The page's script policy, with this request's nonce: on the request so Next stamps the nonce on
  // its scripts, and on the response so the browser enforces it.
  const csp = contentSecurityPolicy(
    newNonce(),
    config?.url ?? null,
    process.env.NODE_ENV === "development",
  );
  const finish = (res: NextResponse): NextResponse => {
    res.headers.set("x-trace-id", traceId);
    res.headers.set("content-security-policy", csp);
    return res;
  };

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(TRACE_HEADER, traceId);
  requestHeaders.set("content-security-policy", csp);
  const pass = () => NextResponse.next({ request: { headers: requestHeaders } });
  let response = pass();

  if (!config) {
    log("error", "admin_not_configured");
    // The status page itself must render, or the browser loops on this redirect.
    return finish(
      path === "/went-wrong"
        ? response
        : NextResponse.redirect(new URL("/went-wrong", request.url)),
    );
  }

  const cookieOptions = sessionCookieOptions(request.headers.get("host"));
  const supabase = createServerClient(config.url, config.anonKey, {
    cookieOptions,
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
    global: { fetch: timedFetch() },
  });

  let result: Awaited<ReturnType<typeof supabase.auth.getClaims>>;
  try {
    result = await supabase.auth.getClaims();
  } catch (err) {
    // A session cookie that isn't a session at all (not JSON, or signed with an algorithm the
    // project doesn't use) makes getClaims throw. It is no session: clear it, so sign-in works again
    // instead of every page failing until the person clears their cookies.
    log("warn", "proxy_session_unreadable", { code: errorCode(err) });
    const stale = request.cookies.getAll().filter((c) => c.name.startsWith("sb-"));
    for (const { name } of stale) request.cookies.delete(name);
    requestHeaders.set("cookie", request.cookies.toString());
    response = pass();
    for (const { name } of stale) {
      response.cookies.set(name, "", { ...cookieOptions, path: "/", maxAge: 0 });
    }
    result = { data: null, error: null };
  }
  const { data, error } = result;
  if (isPublicPath(path)) return finish(response);

  if (error && isAuthRetryableFetchError(error)) {
    // Auth is unreachable: not a sign-out. The page's own guard decides (and fails closed).
    log("warn", "proxy_claims_unreachable", { path });
    return finish(response);
  }
  const claims = data?.claims;
  const target =
    !claims || typeof claims.sub !== "string"
      ? withNext("/sign-in", path)
      : claims.aal !== "aal2"
        ? withNext("/sign-in/verify", path)
        : null;
  if (!target) return finish(response);
  const redirect = NextResponse.redirect(new URL(target, request.url));
  // Keep any cookies the refresh wrote (or cleared) on the way to sign-in.
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  return finish(redirect);
}

export const config = {
  // Everything except Next's own assets and files with an extension (none of which hold data).
  matcher: ["/((?!_next/static|_next/image|.*\\..*).*)"],
};
