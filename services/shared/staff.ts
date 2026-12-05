// Deno-only (imports supabase-js through services/deno.json), typechecked by CI's deno job, like the
// edge function entrypoints that import it.
//
// requireStaff(jwt, area, access) (ADR 0032, DB-2): may this JWT do this work? Yes only for an
// active staff member at aal2 (MFA) whose role has that access to that area in the role x area
// table (app_auth.role_area_access). The database decides: public.staff_role_for(area, access)
// returns the caller's role only when every part of that holds, and null otherwise.
//
// The claims come from auth.getClaims(), which verifies the token (the signing keys, or the auth
// server for a symmetric key) and its expiry. staff_role_for runs AS the user, so it can only ever
// answer for the caller. Fails closed: an unknown area or access, a missing setting, a timeout or
// any error means "no". A refusal is logged with its reason category only: never a token, a user
// id or a claim.
import { createClient } from "@supabase/supabase-js";
import {
  isStaffAccess,
  isStaffArea,
  staffFrom,
  type Staff,
  type StaffAccess,
  type StaffArea,
} from "./auth.ts";
import { withTimeout, type Logger } from "./log.ts";

const TIMEOUT_MS = 5_000;

export type StaffRefusal =
  | "bad_request"
  | "not_configured"
  | "claims_invalid"
  | "below_aal2"
  | "no_access"
  | "lookup_failed";

export async function requireStaff(
  jwt: string,
  area: StaffArea,
  access: StaffAccess,
  log?: Logger,
): Promise<Staff | null> {
  const refuse = (reason: StaffRefusal): null => {
    log?.("warn", "require_staff_refused", { reason, area: String(area), access: String(access) });
    return null;
  };
  // Checked at run time as well as by the types: a caller built from a string must not widen this.
  if (!isStaffArea(area) || !isStaffAccess(access)) return refuse("bad_request");
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !anonKey) return refuse("not_configured");
  try {
    const asUser = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${jwt}` } },
    });
    const { data, error } = await withTimeout(asUser.auth.getClaims(jwt), TIMEOUT_MS, "getClaims");
    if (error || !data) return refuse("claims_invalid");
    // Below aal2 there is no staff role, so no lookup is made.
    if (data.claims.aal !== "aal2" || typeof data.claims.sub !== "string") {
      return refuse("below_aal2");
    }
    const { data: role, error: roleError } = await asUser
      .rpc("staff_role_for", { p_area: area, p_access: access })
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
    if (roleError) return refuse("lookup_failed");
    return staffFrom(data.claims, role) ?? refuse("no_access");
  } catch {
    return refuse("lookup_failed");
  }
}
