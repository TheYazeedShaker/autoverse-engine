"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { sessionCookieOptions } from "../../lib/auth/config";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { evaluateStaff } from "../../lib/auth/staff";
import {
  ALL_MARKETS,
  encodeChoice,
  MARKET_COOKIE,
  MARKET_COOKIE_MAX_AGE,
  parseSubmittedChoice,
} from "../../lib/shell/market-choice";
import { readMarkets } from "../../lib/shell/markets";

// The market switcher's one write (D32, A3b): the person's choice, into their own cookie. A server
// action is a POST anyone can send, so it runs the full guard itself (active staff at aal2; no area:
// every staff role may choose any market for now). The choice is kept only if it is "All markets" or a
// market the database returns. Setting the cookie makes Next render the page again with it. It
// answers whether the choice was kept, so the switcher can say when it wasn't.
export async function chooseMarket(form: FormData): Promise<boolean> {
  const log = await requestLogger();
  const supabase = await serverClient();
  const guard = await evaluateStaff(supabase, null, "r", log);
  switch (guard.kind) {
    case "allow":
      break;
    case "signed_out":
      return redirect("/sign-in");
    case "needs_totp":
      return redirect("/sign-in/verify");
    case "not_staff":
    case "inactive":
      return redirect(`/auth/end?reason=${guard.kind}`);
    case "no_access":
    case "error":
      return false;
  }

  const choice = parseSubmittedChoice(form.get("market"));
  if (choice === null) {
    log("warn", "market_choice_refused", { reason: "not_a_market" });
    return false;
  }
  if (choice !== ALL_MARKETS) {
    const markets = await readMarkets(supabase, log);
    if (!markets?.some((m) => m.code === choice)) {
      log("warn", "market_choice_refused", { reason: markets ? "unknown_market" : "unchecked" });
      return false;
    }
  }

  const store = await cookies();
  store.set(MARKET_COOKIE, encodeChoice(guard.staff.userId, choice), {
    ...sessionCookieOptions((await headers()).get("host")),
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: MARKET_COOKIE_MAX_AGE,
  });
  log("info", "market_chosen", { market: choice });
  return true;
}
