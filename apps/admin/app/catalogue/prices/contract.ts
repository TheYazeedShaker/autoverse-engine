import { z } from "zod";
import { LINK, LINK_MAX, isArabic } from "./rules";

// What the page may ask for, each checked before it is sent. The names and the fields are admin-mutate's, and the
// database checks them all again.

const market = z.string().regex(/^[A-Z]{2}$/);
/** The time exactly as it was read: a Date would drop the microseconds and never match. */
const seen = z.iso.datetime({ offset: true });

const Priced = z.strictObject({
  trim_id: z.guid(),
  market,
  expected_updated_at: seen.nullable(),
  amount: z.number().positive().max(9_999_999_999.99),
  on_request: z.literal(false),
  is_official: z.boolean(),
  source_url: z.string().max(LINK_MAX).regex(LINK).nullable(),
  seen_on: z.iso.date(),
});

export const PriceRequest = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("set_trim_price"),
    input: z.discriminatedUnion("on_request", [
      // One that isn't official always says where it was seen.
      Priced.refine((p) => p.is_official || p.source_url !== null),
      Priced.extend({
        amount: z.null(),
        on_request: z.literal(true),
        is_official: z.literal(true),
        source_url: z.null(),
        seen_on: z.null(),
      }),
    ]),
  }),
  z.strictObject({
    action: z.literal("remove_trim_price"),
    input: z.strictObject({ trim_id: z.guid(), market, expected_updated_at: seen }),
  }),
  z.strictObject({
    action: z.literal("set_car_arabic_name"),
    input: z.strictObject({
      model_id: z.guid(),
      name_ar: z.string().trim().refine(isArabic).nullable(),
      expected_name_ar: z.string(),
    }),
  }),
]);
export type PriceRequest = z.output<typeof PriceRequest>;
