import "server-only";
import { redirect } from "next/navigation";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../flags";
import { withNext, type StaffRoute } from "../routes";
import { readMarkets } from "../shell/markets";
import { readAccess } from "./access";
import type { StaffMember } from "./decide";
import { requestLogger, serverClient } from "./server";
import { evaluateStaff } from "./staff";

// requireStaff(route): the first line of every staff page (routes.test.ts checks it). It runs on
// every request for the page, including client-side navigations (each renders the page on the
// server), on top of the proxy's session and aal checks. Outcomes:
//   - allowed: the staff member, for the page to show;
//   - no session: the sign-in screen; below aal2: the TOTP step (never the page);
//   - not staff or switched off: signed out at /auth/end, which says why;
//   - the area refused: the "no access" page;
//   - anything failing: thrown, so the error page shows "something went wrong".

export class StaffGuardError extends Error {
  constructor(reason: string) {
    super(`staff guard failed: ${reason}`);
    this.name = "StaffGuardError";
  }
}

export async function requireStaff(route: StaffRoute): Promise<StaffMember> {
  const log = await requestLogger();
  const supabase = await serverClient();
  // The flags name nobody, so they are asked for at once; the rest once the session is a person's at aal2.
  // Each is kept for this request and read again by nobody; none of them decides anything here.
  void isFlagEnabled(FLAGS.adminPortal, ADMIN_DISTINCT_ID);
  const result = await evaluateStaff(supabase, route.area, route.access, log, () => {
    void readAccess(supabase, log);
    void readMarkets(supabase, log);
  });
  switch (result.kind) {
    case "allow":
      return result.staff;
    case "signed_out":
      return redirect(withNext("/sign-in", route.path));
    case "needs_totp":
      return redirect(withNext("/sign-in/verify", route.path));
    case "not_staff":
    case "inactive":
      return redirect(`/auth/end?reason=${result.kind}`);
    case "no_access":
      return redirect("/no-access");
    case "error":
      throw new StaffGuardError(result.reason);
  }
}
