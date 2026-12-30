import { z } from "zod";
import { NOTE_MAX, RATE_MAX, TYPED } from "./limits";

// What the Finance page may ask for, each checked before it is sent. The names and inputs are admin-mutate's.

const month = z.iso.date().endsWith("-01");
const decimals = (places: number) => (n: number) => Number(n.toFixed(places)) === n;
const note = z.string().trim().max(NOTE_MAX).nullable();
const seen = z.iso.datetime({ offset: true });
const id = z.number().int().positive();

export const CostRequest = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("save_cost"),
    input: z.strictObject({
      id: id.nullable(),
      month,
      category: z.enum(TYPED),
      amount: z.number().min(0).max(999_999_999_999.99).refine(decimals(2)),
      currency: z.enum(["USD", "EGP"]),
      organisation_id: z.guid().nullable(),
      note,
      recurring: z.boolean(),
      expected_updated_at: seen.nullable(),
    }),
  }),
  z.strictObject({
    action: z.literal("remove_cost"),
    input: z.strictObject({ id, expected_updated_at: seen }),
  }),
  z.strictObject({
    action: z.literal("set_fx_rate"),
    input: z.strictObject({
      month,
      usd_to_egp: z.number().positive().max(RATE_MAX).refine(decimals(6)),
      note,
      expected_usd_to_egp: z.number().nullable(),
    }),
  }),
]);
export type CostRequest = z.output<typeof CostRequest>;
