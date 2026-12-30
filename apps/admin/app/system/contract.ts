import { z } from "zod";
import { systemCopy } from "./copy";
import { EMAIL } from "./rows";

// What the System page may ask to change: each is an admin-mutate action, with its own input. admin-mutate and
// the database check it again. Each says what was on the screen, so nobody saves over somebody else.

const kind = z.string().refine((k) => Object.hasOwn(systemCopy.emails.names, k));
const kinds = z.array(kind).min(1).nullable();
const address = z.string().trim().toLowerCase().max(320).regex(EMAIL);
const seen = z.strictObject({ on: z.boolean(), kinds: z.array(z.string()).nullable() });
const day = z.iso.date();
const country = z.string().regex(/^[A-Z]{2}$/);
const ids = z.array(z.number().int().positive()).min(1).max(200);

const ask = <A extends string, I extends z.ZodType>(action: A, input: I) =>
  z.strictObject({ action: z.literal(action), input });

export const SystemRequest = z.discriminatedUnion("action", [
  ask(
    "save_alert_recipient",
    z.strictObject({ address, on: z.boolean(), kinds, expected: seen.nullable() }),
  ),
  ask("remove_alert_recipient", z.strictObject({ address, expected: seen })),
  ask("set_alert_kind", z.strictObject({ kind, on: z.boolean(), expected_on: z.boolean() })),
  ask(
    "pause_alert_emails",
    z.strictObject({
      paused: z.boolean(),
      until: day.nullable(),
      expected_paused: z.boolean(),
      expected_until: day.nullable(),
    }),
  ),
  ask("solve_problem", z.strictObject({ id: z.number().int().positive() })),
  ask("put_away_problems", z.strictObject({ ids })),
  ask("bring_back_problems", z.strictObject({ ids })),
  ask(
    "mark_ngen_sign_in_fine",
    z.strictObject({
      at: z.iso.datetime({ offset: true }),
      flag: z.enum(["country", "many_refused", "no_access"]),
      country: country.nullable(),
    }),
  ),
  ask("sign_out_ngen_person", z.strictObject({ at: z.iso.datetime({ offset: true }), country })),
  ask(
    "set_ngen_countries",
    z.strictObject({
      organisation_id: z.guid(),
      countries: z.array(country).max(30),
      expected: z.array(country),
    }),
  ),
]);
export type SystemRequest = z.output<typeof SystemRequest>;
export type SystemAction = SystemRequest["action"];
