import { z } from "zod";
import { LENGTHS } from "./copy";

// What may be asked about one brochure's page: each is an admin-mutate action with its own input. It and the database
// check it again. A publish goes with the fingerprint of the page the person looked at.

const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);
const of = {
  brand: id,
  market: z.string().regex(/^[A-Z]{2}$/),
  model: id,
  expected_updated_at: z.iso.datetime({ offset: true }).nullable(),
};
const agreement = {
  agreed_by: z.string().trim().min(2).max(LENGTHS.by).nullable(),
  agreed_on: z.iso.date().nullable(),
  agreement_kept_at: z.string().trim().min(3).max(LENGTHS.kept).nullable(),
};

export const PublishRequest = z.discriminatedUnion("action", [
  z.strictObject({
    ...of,
    ...agreement,
    action: z.literal("publish"),
    fingerprint: z.string().regex(/^[0-9a-f]{32}$/),
    version: z.null(),
  }),
  z.strictObject({
    ...of,
    ...agreement,
    action: z.literal("put_back"),
    fingerprint: z.null(),
    version: z.number().int().positive(),
  }),
]);
export type PublishRequest = z.output<typeof PublishRequest>;

export const TakeDownRequest = z.strictObject({
  ...of,
  offline: z.boolean(),
  /** The brand in the page's address, for a brochure that was never published here. */
  page_brand: id.nullable(),
});
export type TakeDownRequest = z.output<typeof TakeDownRequest>;
