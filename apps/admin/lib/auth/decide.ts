import type { PlatformRole } from "@autoverse/types";
import { isPlatformRole, type StaffArea } from "./roles";

// The guard's decision (ADR 0032 item 2: staff means a verified token at aal2 with an active staff
// profile, and the role x area table allows the route). Pure, so every token and profile state is
// unit-tested. The inputs are already fetched: verified claims (auth.getClaims), the caller's own
// profile row (RLS: own row only), and public.staff_role_for(area, access), the database's answer.
// Anything unexpected refuses: there is no path from a missing value to "allow".

export interface Claims {
  sub?: unknown;
  aal?: unknown;
  email?: unknown;
}

export interface OwnProfile {
  platform_role: unknown;
  brand_id: unknown;
  brand_role: unknown;
  active: unknown;
  display_name: unknown;
}

export interface StaffMember {
  userId: string;
  role: PlatformRole;
  /** The profile's display name, else the sign-in email. Shown to the person themself only. */
  name: string;
  /** They have no display name yet. */
  nameMissing?: true;
}

export type Outcome =
  | { kind: "allow"; staff: StaffMember }
  /** No session, or claims that don't name a user: go to sign-in. */
  | { kind: "signed_out" }
  /** A session below aal2 (a missing aal included): go to the TOTP step, never into a page. */
  | { kind: "needs_totp" }
  /** No profile, or a brand user's profile: signed out, with a sentence. */
  | { kind: "not_staff" }
  /** A staff profile that is switched off: signed out, with a sentence. */
  | { kind: "inactive" }
  /** An active staff member whose role lacks the route's area: the "no access" page. */
  | { kind: "no_access" };

export interface DecideInput {
  claims: Claims | null | undefined;
  /** The caller's own profile row, or null when there is none. */
  profile: OwnProfile | null;
  /** The route's area, or null for pages every active staff member may open (set password). */
  area: StaffArea | null;
  /** public.staff_role_for(area, access): the caller's role when allowed, else null. */
  areaRole: unknown;
}

export function decide({ claims, profile, area, areaRole }: DecideInput): Outcome {
  if (!claims || typeof claims.sub !== "string" || claims.sub.length === 0) {
    return { kind: "signed_out" };
  }
  if (claims.aal !== "aal2") return { kind: "needs_totp" };
  return decideProfile({ ...claims, sub: claims.sub }, profile, area, areaRole);
}

/**
 * The profile part alone: also used at the TOTP step (aal1), where staff_role_for can't answer yet,
 * so someone who isn't active staff is signed out before they are asked for a code or to enrol.
 */
export function decideProfile(
  claims: Claims & { sub: string },
  profile: OwnProfile | null,
  area: StaffArea | null,
  areaRole: unknown,
): Outcome {
  if (!profile) return { kind: "not_staff" };
  // A profile is staff or brand, never both (A2's CHECK); anything brand-side is not staff here.
  if (profile.brand_id != null || profile.brand_role != null) return { kind: "not_staff" };
  if (!isPlatformRole(profile.platform_role)) return { kind: "not_staff" };
  if (profile.active !== true) return { kind: "inactive" };
  if (area !== null) {
    // The database checks aal2, active and the area itself. Its answer must be this same role: a
    // different one means the two reads disagree (a role changed between them), so refuse.
    if (areaRole !== profile.platform_role) return { kind: "no_access" };
  }
  const own = typeof profile.display_name === "string" ? profile.display_name.trim() : "";
  const who = { userId: claims.sub, role: profile.platform_role };
  if (own) return { kind: "allow", staff: { ...who, name: own } };
  const email = typeof claims.email === "string" ? claims.email : "";
  return { kind: "allow", staff: { ...who, name: email, nameMissing: true } };
}
