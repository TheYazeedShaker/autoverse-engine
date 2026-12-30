import { z } from "zod";
import { COUNTRIES, LANGUAGES } from "./countries";

// What the page may ask for, each checked before it is sent. The names are admin-mutate's actions.

const id = z.guid();
const market = z.string().regex(/^[A-Z]{2}$/);
/** null: no configurator. */
const configurator = z.guid().nullable();

export const MarketRequest = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("add_car_market"),
    input: z.strictObject({ model_id: id, market, configurator_id: configurator }),
  }),
  z.strictObject({
    action: z.literal("set_car_market_configurator"),
    input: z.strictObject({
      model_id: id,
      market,
      expected_configurator_id: configurator,
      configurator_id: configurator,
    }),
  }),
  z.strictObject({
    action: z.literal("remove_car_market"),
    input: z.strictObject({ model_id: id, market, expected_configurator_id: configurator }),
  }),
  z.strictObject({
    action: z.literal("add_brand_market"),
    input: z.strictObject({
      brand_id: id,
      market: z.string().refine((code) => Object.hasOwn(COUNTRIES, code)),
      language: z.enum(LANGUAGES),
    }),
  }),
  z.strictObject({
    action: z.literal("remove_brand_market"),
    input: z.strictObject({
      brand_id: id,
      market,
      expected_updated_at: z.iso.datetime({ offset: true }),
    }),
  }),
]);
export type MarketRequest = z.output<typeof MarketRequest>;

/** As admin-mutate takes it: a brand's money and language come from the country. */
export function toMutate({ action, input }: MarketRequest): Record<string, unknown> {
  if (action !== "add_brand_market") return input;
  const { language, ...rest } = input;
  return {
    ...rest,
    currency: COUNTRIES[input.market],
    locale: `${language}-${input.market}`,
  };
}
