import { z } from "zod";
import { EMAIL, MARKET_CODE } from "./edit-rules";

// What the Clients page may ask to change: each is an admin-mutate action with its own input, but the two that
// send an email, which are client-people's. They and the database check it again. Each says what was on the
// screen, so nobody saves over somebody else.

const organisation_id = z.guid();
const user_id = z.guid();
const brand_id = z.string().min(1).max(200);
const seen = z.iso.datetime({ offset: true });
const market = z.string().regex(MARKET_CODE).nullable();
const role = z.enum(["owner", "creator", "viewer"]);
const words = (max: number) => z.string().trim().max(max).nullable();
const email = z.string().trim().max(200).regex(EMAIL).nullable();
const name = z.string().trim().min(1).max(160);
const details = {
  name_ar: words(160).optional(),
  country: words(60).optional(),
  currency: z.enum(["USD", "EGP"]).optional(),
  billing_email: email.optional(),
  notes: words(2000).optional(),
};

const ask = <A extends string, I extends z.ZodType>(action: A, input: I) =>
  z.strictObject({ action: z.literal(action), input });

export const ClientsRequest = z.discriminatedUnion("action", [
  ask("add_client", z.strictObject({ name, ...details })),
  ask(
    "update_client",
    z.strictObject({
      organisation_id,
      changes: z.strictObject({ name: name.optional(), ...details }),
      expected_updated_at: seen,
    }),
  ),
  ask(
    "archive_client",
    z.strictObject({
      organisation_id,
      typed_name: z.string().min(1).max(200),
      expected_updated_at: seen,
    }),
  ),
  ask("bring_back_client", z.strictObject({ organisation_id, expected_updated_at: seen })),
  ask("add_client_brand", z.strictObject({ organisation_id, brand_id, market })),
  ask(
    "change_client_brand_market",
    z.strictObject({
      organisation_id,
      brand_id,
      market,
      expected_market: z.string().max(40).nullable(),
    }),
  ),
  ask(
    "take_off_client_brand",
    z.strictObject({ organisation_id, brand_id, expected_market: z.string().max(40).nullable() }),
  ),
  ask(
    "set_brand_contact",
    z.strictObject({
      organisation_id,
      brand_id,
      changes: z.strictObject({
        contact_name: words(160).optional(),
        contact_email: email.optional(),
        notes: details.notes,
      }),
      expected_updated_at: seen.nullable(),
    }),
  ),
  ask(
    "set_client_person_role",
    z.strictObject({ organisation_id, user_id, role, expected_role: role }),
  ),
  ask("remove_client_person", z.strictObject({ organisation_id, user_id, expected_role: role })),
  ask(
    "invite",
    z.strictObject({ organisation_id, email: z.string().trim().max(254).regex(EMAIL), role }),
  ),
  ask("resend", z.strictObject({ organisation_id, user_id })),
]);
export type ClientsRequest = z.output<typeof ClientsRequest>;
