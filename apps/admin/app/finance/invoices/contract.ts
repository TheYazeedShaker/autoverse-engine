import { z } from "zod";
import { KINDS, MAX, METHODS } from "./limits";

// What the invoice forms may ask for, each checked before it is sent. The names and inputs are admin-mutate's.

const id = z.guid();
const day = z.iso.date();
const seen = z.iso.datetime({ offset: true });
const decimals = (places: number) => (n: number) => Number(n.toFixed(places)) === n;
const needed = (max: number) => z.string().trim().min(1).max(max);
const optional = (max: number) => z.string().trim().max(max).nullable();
const number = z
  .string()
  .trim()
  .regex(/^NM-\d{4}-\d{4,}$/);

export const DraftInput = z.strictObject({
  id: id.nullable(),
  organisation_id: id,
  currency: z.enum(["USD", "EGP"]),
  issue_date: day,
  due_date: day,
  period_from: day.nullable(),
  period_to: day.nullable(),
  tax_rate: z.number().min(0).max(1).refine(decimals(4)),
  notes: optional(MAX.notes),
  lines: z
    .array(
      z.strictObject({
        id: z.number().int().positive().nullable(),
        description: needed(MAX.line),
        description_ar: optional(MAX.line),
        kind: z.enum(KINDS),
        quantity: z
          .number()
          .min(-MAX.quantity)
          .max(MAX.quantity)
          .refine((n) => n !== 0)
          .refine(decimals(3)),
        unit_price: z.number().min(-MAX.price).max(MAX.price).refine(decimals(2)),
      }),
    )
    .min(1)
    .max(MAX.lines),
  expected_updated_at: seen.nullable(),
});
export type DraftInput = z.output<typeof DraftInput>;

export const SendInput = z.strictObject({
  id,
  typed_number: number,
  send_to: needed(320),
  expected_updated_at: seen,
});
export type SendInput = z.output<typeof SendInput>;

export const InvoiceRequest = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("void_invoice"),
    input: z.strictObject({
      id,
      typed_number: number.nullable(),
      reason: needed(MAX.reason),
      expected_updated_at: seen,
    }),
  }),
  z.strictObject({
    action: z.literal("record_payment"),
    input: z.strictObject({
      invoice_id: id,
      amount: z.number().positive().max(999_999_999_999.99).refine(decimals(2)),
      paid_on: day,
      method: z.enum(METHODS),
      reference: optional(MAX.reference),
      note: optional(MAX.notes),
      expected_updated_at: seen,
    }),
  }),
  z.strictObject({
    action: z.literal("void_payment"),
    input: z.strictObject({
      id: z.number().int().positive(),
      reason: needed(MAX.reason),
      expected_updated_at: seen,
    }),
  }),
  z.strictObject({
    action: z.literal("settle_invoice_send"),
    input: z.strictObject({ send_id: id, arrived: z.boolean() }),
  }),
]);
export type InvoiceRequest = z.output<typeof InvoiceRequest>;

export const Nothing = z.strictObject({});
