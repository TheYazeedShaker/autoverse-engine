import type { PlatformRole } from "@autoverse/types";
import { z } from "zod";
import { PLATFORM_ROLES } from "../../lib/auth/roles";
import { MAX_EMAIL, validName } from "./invite-rules";

// What the Users page's server action takes and answers, and what the staff-admin function answers
// (services/staff-admin/README.md). Checked on both sides of each boundary. actions.test.ts runs these
// against the function's own handler, so the two can't drift apart. Server
// only at run time: the page's own code imports its types.

export const STAFF_ACTIONS = [
  "invite",
  "resend",
  "switch_off",
  "switch_on",
  "reset_totp",
  "change_role",
] as const;
export type StaffAction = (typeof STAFF_ACTIONS)[number];

const inviteName = z.string().trim().refine(validName);
const inviteEmail = z.string().trim().toLowerCase().max(MAX_EMAIL).pipe(z.email());

const target = z.strictObject({ user_id: z.guid() });

/**
 * One request, as staff-admin takes it. The name is required here (the function leaves it optional):
 * the list can show no email, so a person without a name couldn't be told apart.
 */
export const StaffRequest = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("invite"),
    input: z.strictObject({
      email: inviteEmail,
      role: z.enum(PLATFORM_ROLES),
      display_name: inviteName,
    }),
  }),
  z.strictObject({ action: z.literal("resend"), input: target }),
  z.strictObject({ action: z.literal("switch_off"), input: target }),
  z.strictObject({ action: z.literal("switch_on"), input: target }),
  z.strictObject({ action: z.literal("reset_totp"), input: target }),
  z.strictObject({
    action: z.literal("change_role"),
    input: z.strictObject({ user_id: z.guid(), role: z.enum(PLATFORM_ROLES) }),
  }),
]);
export type StaffRequest = z.output<typeof StaffRequest>;

/**
 * done: the function said it did it. refused: it was not done. unconfirmed: nobody knows, so the
 * page says so and offers no second try until the person has looked.
 */
export type StaffActionResult =
  | { kind: "done" }
  | { kind: "refused"; message: string }
  | { kind: "unconfirmed"; message: string };

/** One staff member, as the list shows them. */
export interface StaffUser {
  id: string;
  /** Null when no name is saved. */
  name: string | null;
  role: PlatformRole;
  active: boolean;
  you: boolean;
  /** Shown when the name alone doesn't say who it is (none, or shared): the end of their id. */
  shortId: string | null;
  /** Their sign-in account; null when the database can't give it (yet). */
  account: StaffAccount | null;
}

export interface StaffAccount {
  email: string | null;
  /** Already written out: "3h ago"; null when they never were. */
  lastActive: string | null;
  /** Invited, and has never signed in. */
  pending: boolean;
}

/** What each role may do, by the areas' plain names. */
export type RoleAreas = Record<PlatformRole, { change: string[]; view: string[] }>;
