// Deno-only (imports supabase-js through services/deno.json), typechecked by CI's deno job, like the
// edge function entrypoints that import it.
//
// requireStaff (ADR 0032, the DB-1 part): may this JWT do privileged work? Today's rule is the
// manager rule, the scope of app_auth.can_manage_tenancy(): verified claims at aal2 (MFA), and a
// superadmin or ops profile. DB-2 adds the active profile and the role x area check; until then an
// area cannot be asked for, and asking for one is refused rather than ignored.
//
// The claims come from auth.getClaims(), which verifies the token (the signing keys, or the auth
// server for a symmetric key) and its expiry. The profile lookup runs AS the user, so RLS decides
// what it can see (a user reads only their own profile). Fails closed: a missing setting, a timeout
// or any error means "no".
import { createClient } from "@supabase/supabase-js";
import { staffFrom, type Staff } from "./auth.ts";
import { withTimeout } from "./log.ts";

const TIMEOUT_MS = 5_000;

export interface RequireStaffOptions {
  /** Not yet: DB-2 adds the role x area check. Passing one is refused. */
  area?: string;
}

export async function requireStaff(
  jwt: string,
  options: RequireStaffOptions = {},
): Promise<Staff | null> {
  if (options.area !== undefined) return null;
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !anonKey) return null;
  try {
    const asUser = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${jwt}` } },
    });
    const { data, error } = await withTimeout(asUser.auth.getClaims(jwt), TIMEOUT_MS, "getClaims");
    if (error || !data) return null;
    // Below aal2 there is no staff role to look up, so no lookup is made.
    if (data.claims.aal !== "aal2" || typeof data.claims.sub !== "string") return null;
    const { data: profile, error: profileError } = await asUser
      .from("profiles")
      .select("platform_role")
      .eq("id", data.claims.sub)
      .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
      .maybeSingle();
    if (profileError) return null;
    return staffFrom(data.claims, profile?.platform_role);
  } catch {
    return null;
  }
}
