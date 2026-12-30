import { isAuthRetryableFetchError, type SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";
import { z } from "zod";
import type { Logger } from "../log";
import { AUTH_TIMEOUT_MS } from "./config";
import { decide, decideProfile, type Claims, type OwnProfile, type Outcome } from "./decide";
import type { StaffAccess, StaffArea } from "./roles";

// The guard's reads, for one request, as the signed-in person (their JWT; RLS and the database's
// own checks apply):
//   1. auth.getClaims(): verifies the access token (the project's signing keys, or the auth server
//      for a symmetric key) and its expiry. Never getSession(), which trusts the cookie as it is.
//   2. their own profile row (profiles_self_read: own row only);
//   3. public.staff_role_for(area, access): the database's answer from A2's role x area table.
// 2 and 3 run together, each once, with a deadline (postgrest-js would otherwise retry a failed
// read with backoff): the guard runs on every request, so it fails fast and the person's "try again"
// is the retry. While a page renders, each answer is kept for that request alone (the layout's guard and
// the page's own are then one set of reads); the decision is still made each time. Any failure, timeout or unexpected shape is "error": the page shows "something went
// wrong" and nothing is let through.

export type GuardResult = Outcome | { kind: "error"; reason: string };

const PROFILE_COLUMNS = "platform_role, brand_id, brand_role, active, display_name";

// The two answers, as A2's schema gives them. A row or a role of any other shape is "error".
const ProfileRows = z
  .array(
    z.object({
      platform_role: z.string().nullable(),
      brand_id: z.string().nullable(),
      brand_role: z.string().nullable(),
      active: z.boolean(),
      display_name: z.string().nullable(),
    }),
  )
  .max(1);
/** staff_role_for's answer: the caller's role when the area allows it, else null. */
export const AreaRole = z.string().nullable();

const verifiedClaims = cache(
  async (supabase: SupabaseClient): Promise<{ claims: Claims | null } | { error: string }> => {
    const { data, error } = await supabase.auth.getClaims();
    if (error) {
      // A network or server failure is not "signed out": it must not bounce a signed-in person to
      // the sign-in screen. Anything else (bad signature, expired, no session) means no session.
      return isAuthRetryableFetchError(error) ? { error: "claims_unreachable" } : { claims: null };
    }
    return { claims: (data?.claims as Claims | undefined) ?? null };
  },
);

const ownProfile = cache(
  async (
    supabase: SupabaseClient,
    userId: string,
  ): Promise<{ profile: OwnProfile | null } | { error: string }> => {
    const { data, error } = await supabase
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .eq("id", userId)
      .limit(1)
      .retry(false)
      .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
    if (error) return { error: "profile_lookup_failed" };
    const rows = ProfileRows.safeParse(data);
    if (!rows.success) return { error: "profile_shape" };
    return { profile: rows.data[0] ?? null };
  },
);

const areaRole = cache(
  async (
    supabase: SupabaseClient,
    area: StaffArea,
    access: StaffAccess,
  ): Promise<{ role: unknown } | { error: string }> => {
    const { data, error } = await supabase
      .rpc("staff_role_for", { p_area: area, p_access: access })
      .retry(false)
      .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
    if (error) return { error: "area_lookup_failed" };
    const role = AreaRole.safeParse(data);
    return role.success ? { role: role.data } : { error: "area_shape" };
  },
);

/**
 * The full guard for a staff page: claims, aal2, profile, area. `alongside` starts once the session is
 * known to be a person's at aal2, beside the reads that decide, for what the page will need next.
 */
export async function evaluateStaff(
  supabase: SupabaseClient,
  area: StaffArea | null,
  access: StaffAccess,
  log: Logger,
  alongside?: () => void,
): Promise<GuardResult> {
  try {
    const verified = await verifiedClaims(supabase);
    if ("error" in verified) return refuse(log, { kind: "error", reason: verified.error }, area);
    const { claims } = verified;
    // No session, or below aal2: decided from the claims alone, with no database read.
    const early = decide({ claims, profile: null, area, areaRole: null });
    if (early.kind === "signed_out" || early.kind === "needs_totp") return refuse(log, early, area);
    const userId = (claims as Claims & { sub: string }).sub;
    alongside?.();
    const [profileResult, roleResult] = await Promise.all([
      ownProfile(supabase, userId),
      area === null ? Promise.resolve({ role: null }) : areaRole(supabase, area, access),
    ]);
    if ("error" in profileResult)
      return refuse(log, { kind: "error", reason: profileResult.error }, area);
    if ("error" in roleResult)
      return refuse(log, { kind: "error", reason: roleResult.error }, area);
    const outcome = decide({
      claims,
      profile: profileResult.profile,
      area,
      areaRole: roleResult.role,
    });
    return outcome.kind === "allow" ? outcome : refuse(log, outcome, area);
  } catch (err) {
    return refuse(
      log,
      { kind: "error", reason: err instanceof Error ? err.name : "unknown" },
      area,
    );
  }
}

/**
 * The TOTP step's check, at aal1: is this an active staff member? staff_role_for can't answer below
 * aal2, so only the profile is read. Someone who isn't active staff is signed out before being
 * asked for a code, or to enrol a factor on their account.
 */
export async function evaluateForTotp(supabase: SupabaseClient, log: Logger): Promise<GuardResult> {
  try {
    const verified = await verifiedClaims(supabase);
    if ("error" in verified) return refuse(log, { kind: "error", reason: verified.error }, null);
    const { claims } = verified;
    if (!claims || typeof claims.sub !== "string" || claims.sub.length === 0) {
      return { kind: "signed_out" };
    }
    const result = await ownProfile(supabase, claims.sub);
    if ("error" in result) return refuse(log, { kind: "error", reason: result.error }, null);
    const outcome = decideProfile(claims as Claims & { sub: string }, result.profile, null, null);
    if (outcome.kind !== "allow") return refuse(log, outcome, null);
    // Active staff. Already at aal2: the caller sends them on; else they take the TOTP step.
    return claims.aal === "aal2" ? outcome : { kind: "needs_totp" };
  } catch (err) {
    return refuse(
      log,
      { kind: "error", reason: err instanceof Error ? err.name : "unknown" },
      null,
    );
  }
}

function refuse<T extends GuardResult>(log: Logger, result: T, area: StaffArea | null): T {
  // Reason categories only: never a token, a user id, an email or a claim.
  const reason = result.kind === "error" ? result.reason : result.kind;
  log(result.kind === "error" ? "error" : "info", "staff_guard_refused", {
    reason,
    area: area ?? "self",
  });
  return result;
}
