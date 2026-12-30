import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { StaffMember } from "../../lib/auth/decide";
import { requestLogger, serverClient } from "../../lib/auth/server";
import { readCommercial, type Read } from "../../lib/commercial/read";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../lib/flags";
import type { Logger } from "../../lib/log";
import { mayRead } from "../../lib/overview/read";

// What the forms for a client's contract, charges, exceptions and top-ups start from
// (public.admin_contract_to_edit). Only for who may change clients or prices; an amount only for who sees them.

const day = z.iso.date().nullable();
const text = z.string().nullable();
const amount = z.number().nullable();
const currency = z.enum(["USD", "EGP"]);
const id = z.number().int().positive();

export const ContractToEdit = z.object({
  state: z.string(),
  today: z.iso.date(),
  client: z.object({ id: z.string(), name: z.string(), currency, archived: z.boolean() }),
  /** What this person may change. */
  may: z.object({
    contract: z.boolean(),
    amount: z.boolean(),
    exceptions: z.boolean(),
    topups: z.boolean(),
  }),
  contract: z
    .object({
      plan_id: text,
      plan_name: text,
      status: z.enum(["trial", "active", "past_due", "paused"]),
      billing_cycle: z.enum(["monthly", "yearly"]),
      currency,
      price: amount,
      starts_on: day,
      renews_on: day,
      ends_on: day,
      trial_ends_on: day,
      auto_pause_on_end: z.boolean(),
      notes: text,
      notes_withheld: z.boolean(),
    })
    .nullable(),
  charges: z.array(
    z.object({
      id,
      kind: z.enum(["configurator", "addon", "production"]),
      ref: text,
      label: text,
      quantity: z.number(),
      unit_price: amount,
      /** It has an amount, seen or not: then only the owner changes it. */
      priced: z.boolean(),
      recurring: z.boolean(),
      starts_on: day,
      ends_on: day,
      invoiced: z.boolean(),
    }),
  ),
  exceptions: z.array(
    z.object({
      key: z.string(),
      value: z.unknown(),
      reason: text,
      expires_on: day,
      ended: z.boolean(),
    }),
  ),
  /** null for who may not change prices. */
  topups: z
    .array(
      z.object({
        id,
        tokens: z.number(),
        left: z.number(),
        price: amount,
        currency,
        bought_on: z.iso.date(),
        expires_on: z.iso.date(),
        corrects: id.nullable(),
        invoiced: z.boolean(),
      }),
    )
    .nullable(),
  topups_open: z.boolean(),
  plans: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      active: z.boolean(),
      price_monthly: amount,
      price_yearly: amount,
      currency: currency.nullable(),
    }),
  ),
  features: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      kind: z.enum(["flag", "number", "choice"]),
      choices: z.array(z.string()).nullable(),
      plan_value: z.unknown(),
    }),
  ),
  defaults: z
    .object({
      trial_days_default: z.number().int().positive().max(366).optional().catch(undefined),
      topup_validity_months: z.number().int().positive().max(120).optional().catch(undefined),
      topup_packs: z
        .array(z.object({ tokens: z.number().int().positive(), price: z.number().nonnegative() }))
        .optional()
        .catch(undefined),
    })
    .nullable(),
});
export type ContractToEdit = z.output<typeof ContractToEdit>;

const readContractToEdit = (supabase: SupabaseClient, id: string, log: Logger) =>
  readCommercial(
    "admin_contract_to_edit",
    ContractToEdit,
    log,
    async (deadline) =>
      await supabase
        .rpc("admin_contract_to_edit", { p_org_id: id })
        .retry(false)
        .abortSignal(deadline),
  );

/** null: this person changes nothing of a client's contract here, and nothing is asked. */
export async function requestContractToEdit(
  staff: StaffMember,
  id: string,
): Promise<Read<ContractToEdit> | null> {
  if (!(await isFlagEnabled(FLAGS.adminContractsEdit, ADMIN_DISTINCT_ID))) return null;
  const [supabase, log] = [await serverClient(), await requestLogger()];
  const may = await Promise.all(
    (["clients", "prices"] as const).map((area) => mayRead(supabase, staff, area, log, "w")),
  );
  return may.includes(true) ? readContractToEdit(supabase, id, log) : null;
}
