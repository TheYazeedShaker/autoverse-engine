import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { requestLogger, serverClient, signOutHere } from "../../lib/auth/server";
import { MARKET_COOKIE } from "../../lib/shell/market-choice";

// Sign out: POST only (a form button), so a link or an image elsewhere can't sign anyone out, and
// only from the admin's own pages: a form on another site, or on a sibling subdomain the session
// cookie would still reach, is refused. Then the signed-out screen. The market choice (A3b) goes
// too: it names the person's user id, and a shared browser shouldn't keep it.

export async function POST(request: Request) {
  const log = await requestLogger();
  if (!fromThisOrigin(request)) {
    log("warn", "sign_out_refused");
    return new NextResponse(null, { status: 403 });
  }
  await signOutHere(await serverClient(), log);
  (await cookies()).delete(MARKET_COOKIE);
  log("info", "signed_out");
  // 303: the browser follows with a GET.
  return NextResponse.redirect(new URL("/signed-out", request.url), 303);
}

/**
 * Every current browser says where a request came from in Sec-Fetch-Site. Without it, the Origin
 * header decides. The admin's Referrer-Policy makes a browser send `Origin: null` on its own POSTs,
 * so an Origin check alone would refuse the admin itself; a browser that sends neither header is
 * let through, as SameSite cookies already stop other sites.
 */
function fromThisOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}
