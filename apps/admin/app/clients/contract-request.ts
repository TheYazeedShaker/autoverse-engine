import { z } from "zod";
import type { ActionResult } from "../../lib/action-result";
import type { Effect } from "./contract-effect";
import { SIZES } from "./contract-rules";

// What may be asked about a client's contract, charges, exceptions and top-ups: each is an admin-mutate action with
// its own input. It and the database check it again. `expected_state` is what the forms were filled from.

const day = z.iso.date();
const amount = z.number().min(0).max(9_999_999_999.99);
const words = (max: number) => z.string().trim().max(max);
const tokens = z.number().int().max(SIZES.tokens);
const id = z.number().int().positive();
const STATE = /^[0-9a-f]{32}$/;
const of = { organisation_id: z.guid(), expected_state: z.string().regex(STATE) };
/** A change that can touch what the client uses is asked twice: what would it do (preview), then yes to that. */
const asked = { ...of, preview: z.boolean(), confirmed: z.string().regex(STATE).nullable() };
const key = z.string().regex(/^[a-z0-9_.]{1,100}$/);

const ask = <A extends string, I extends z.ZodType>(action: A, input: I) =>
  z.strictObject({ action: z.literal(action), input });

export const ContractRequest = z.discriminatedUnion("action", [
  ask(
    "save_contract",
    z.strictObject({
      ...asked,
      changes: z.strictObject({
        plan_id: z.string().min(1).max(64).optional(),
        status: z.enum(["trial", "active", "past_due", "paused"]).optional(),
        billing_cycle: z.enum(["monthly", "yearly"]).optional(),
        starts_on: day.optional(),
        renews_on: day.nullable().optional(),
        ends_on: day.nullable().optional(),
        trial_ends_on: day.nullable().optional(),
        auto_pause_on_end: z.boolean().optional(),
        price: amount.nullable().optional(),
        notes: words(SIZES.notes).nullable().optional(),
      }),
    }),
  ),
  ask("end_contract", z.strictObject({ ...asked, typed_name: words(200).min(1) })),
  ask(
    "save_charge",
    z.strictObject({
      ...of,
      id: id.nullable(),
      changes: z.strictObject({
        kind: z.enum(["configurator", "addon", "production"]).optional(),
        label: words(SIZES.charge).nullable().optional(),
        quantity: z.number().int().min(1).max(SIZES.quantity).optional(),
        unit_price: amount.nullable().optional(),
        recurring: z.boolean().optional(),
        starts_on: day.nullable().optional(),
        ends_on: day.nullable().optional(),
      }),
    }),
  ),
  ask("remove_charge", z.strictObject({ ...of, id })),
  ask(
    "save_exception",
    z.strictObject({
      ...asked,
      key,
      value: z.union([z.boolean(), z.number().min(0), words(100), z.null()]),
      reason: words(SIZES.reason).min(1),
      expires_on: day.nullable(),
    }),
  ),
  ask("end_exception", z.strictObject({ ...asked, key })),
  ask(
    "add_topup",
    z.strictObject({
      ...asked,
      tokens: tokens.min(1),
      price: amount,
      bought_on: day.nullable(),
      expires_on: day.nullable(),
      note: words(SIZES.reason).nullable(),
    }),
  ),
  ask(
    "correct_topup",
    z.strictObject({
      ...asked,
      id,
      tokens: tokens.min(0),
      price: amount,
      reason: words(SIZES.correction).min(1),
    }),
  ),
]);
export type ContractRequest = z.output<typeof ContractRequest>;

export type ContractResult = ActionResult & {
  /** A preview's answer: nothing was saved. changed: false when it is all like that already. */
  preview?: { changed: boolean; effect: Effect };
};
