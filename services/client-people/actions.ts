// client-people's two actions and their inputs (Zod). Unknown keys are refused, never passed on. A role
// and a removal send no email, so they are admin-mutate's.
import { z } from "zod";
import type { ClientRole } from "../../packages/engine-core/src/database.types.ts";

const ROLES = ["owner", "creator", "viewer"] as const satisfies readonly ClientRole[];
const TRACE_ID = /^[A-Za-z0-9-]{8,64}$/;
const organisation_id = z.guid({ error: "organisation_id must be a UUID" });
const trace_id = z
  .string()
  .regex(TRACE_ID, "trace_id must be 8 to 64 letters, digits or -")
  .optional();

const request = z.discriminatedUnion(
  "action",
  [
    z.strictObject({
      action: z.literal("invite"),
      input: z.strictObject({
        organisation_id,
        email: z
          .string({ error: "email is required" })
          .trim()
          .toLowerCase()
          .max(254, "email must be at most 254 characters")
          .pipe(z.email({ error: "email must be an email address" })),
        role: z.enum(ROLES, { error: "role must be owner, creator or viewer" }),
      }),
      trace_id,
    }),
    z.strictObject({
      action: z.literal("resend"),
      input: z.strictObject({
        organisation_id,
        user_id: z.guid({ error: "user_id must be a UUID" }),
      }),
      trace_id,
    }),
  ],
  { error: "action must be invite or resend" },
);

export type ClientPeopleRequest = z.output<typeof request>;
export type FieldIssue = { path: string; message: string };

export function parseRequest(
  body: unknown,
): { ok: true; request: ClientPeopleRequest } | { ok: false; issues: FieldIssue[] } {
  const parsed = request.safeParse(body);
  if (parsed.success) return { ok: true, request: parsed.data };
  return {
    ok: false,
    issues: parsed.error.issues.map((issue) => ({
      path: issue.path.map(String).join(".") || "(body)",
      message: issue.message,
    })),
  };
}
