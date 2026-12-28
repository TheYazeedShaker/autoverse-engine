// staff-admin's closed list of actions and their inputs (Zod). Each action's input is validated
// before any call is made on it; unknown keys are refused, never passed on.
import { z } from "zod";
import { PLATFORM_ROLES } from "../shared/auth.ts";

export const ACTION_NAMES = [
  "invite",
  "resend",
  "switch_off",
  "switch_on",
  "reset_totp",
  "change_role",
] as const;
export type ActionName = (typeof ACTION_NAMES)[number];

const TRACE_ID = /^[A-Za-z0-9-]{8,64}$/;
// The same rule the database applies (staff_admin_invite): one line, at most 120 characters.
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const CONTROL = /[\u0000-\u001f\u007f]/;

const userId = z.guid({ error: "user_id must be a UUID" });
const target = z.strictObject({ user_id: userId });
const role = z.enum(PLATFORM_ROLES, { error: `role must be one of: ${PLATFORM_ROLES.join(", ")}` });

export const INPUTS = {
  invite: z.strictObject({
    email: z
      .string({ error: "email is required" })
      .trim()
      .toLowerCase()
      .max(254, "email must be at most 254 characters")
      .pipe(z.email({ error: "email must be an email address" })),
    role,
    display_name: z
      .string({ error: "display_name must be a string" })
      .trim()
      .min(1, "display_name must not be empty")
      .max(120, "display_name must be at most 120 characters")
      .refine((value) => !CONTROL.test(value), { error: "display_name must be on one line" })
      .optional(),
  }),
  resend: target,
  switch_off: target,
  switch_on: target,
  reset_totp: target,
  change_role: z.strictObject({ user_id: userId, role }),
} satisfies Record<ActionName, z.ZodType>;

export type Inputs = { [A in ActionName]: z.output<(typeof INPUTS)[A]> };

export type Request = {
  [A in ActionName]: { action: A; input: Inputs[A]; traceId?: string };
}[ActionName];

const envelope = z.strictObject({
  action: z.enum(ACTION_NAMES, { error: `action must be one of: ${ACTION_NAMES.join(", ")}` }),
  input: z.unknown(),
  trace_id: z.string().regex(TRACE_ID, "trace_id must be 8 to 64 letters, digits or -").optional(),
});

export type FieldIssue = { path: string; message: string };

export function parseRequest(
  body: unknown,
): { ok: true; request: Request } | { ok: false; issues: FieldIssue[] } {
  const outer = envelope.safeParse(body);
  if (!outer.success) return { ok: false, issues: toIssues(outer.error.issues, []) };
  const { action, input, trace_id } = outer.data;
  const inner = INPUTS[action].safeParse(input);
  if (!inner.success) return { ok: false, issues: toIssues(inner.error.issues, ["input"]) };
  return { ok: true, request: { action, input: inner.data, traceId: trace_id } as Request };
}

function toIssues(issues: readonly z.core.$ZodIssue[], prefix: string[]): FieldIssue[] {
  return issues.map((issue) => ({
    path: [...prefix, ...issue.path.map(String)].join(".") || "(body)",
    message: issue.message,
  }));
}
