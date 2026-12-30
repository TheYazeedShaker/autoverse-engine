import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { readCommercial } from "../../lib/commercial/read";
import type { Logger } from "../../lib/log";

// Every client, and one client's record (public.admin_clients and public.admin_client). Amounts are
// null, and money_withheld true, for a role that may not see them; a text about money is null too.

const day = z.iso.date().nullable();
const text = z.string().nullable();
const amount = z.number().nonnegative().nullable();
const count = z.number().nonnegative();
const currency = z.enum(["USD", "EGP"]);
const contractStatus = z.enum(["trial", "active", "past_due", "paused", "cancelled", "ended"]);
export type ContractStatus = z.output<typeof contractStatus>;
const relationship = z.enum(["active", "trial", "paused", "ended"]);
const cycle = z.enum(["monthly", "yearly"]);
const kind = z.enum(["client", "internal"]);

export const ClientRows = z.array(
  z.object({
    org_id: z.string(),
    name: z.string(),
    kind,
    status: relationship,
    brand_ids: z.array(z.string()),
    plan_id: text,
    plan_name: text,
    subscription_status: contractStatus.nullable(),
    contract_currency: currency.nullable(),
    billing_cycle: cycle.nullable(),
    renews_on: day,
    ends_on: day,
    trial_ends_on: day,
    monthly_value: amount,
    money_withheld: z.boolean(),
  }),
);
export type ClientRow = z.output<typeof ClientRows>[number];

const Contract = z.object({
  id: z.string(),
  plan_id: text,
  plan_name: text,
  status: contractStatus,
  billing_cycle: cycle,
  currency,
  price: amount,
  monthly_value: amount,
  starts_on: day,
  renews_on: day,
  ends_on: day,
  trial_ends_on: day,
  auto_pause_on_end: z.boolean(),
  notes: text,
});
export type Contract = z.output<typeof Contract>;

export const ClientRecord = z.object({
  /** Today in Cairo, the day every contract is counted from. */
  today: z.iso.date(),
  money_withheld: z.boolean(),
  client: z.object({
    id: z.string(),
    name: z.string(),
    name_ar: text,
    kind,
    country: text,
    currency,
    billing_email: text,
    status: relationship,
    notes: text,
    created_at: z.string(),
  }),
  brands: z.array(z.object({ brand_id: z.string(), market: text })),
  subscription: Contract.nullable(),
  past_subscriptions: z.array(Contract),
  items: z.array(
    z.object({
      id: count,
      kind: z.enum(["configurator", "addon", "production"]),
      ref: text,
      label: text,
      quantity: count,
      unit_price: amount,
      recurring: z.boolean(),
      starts_on: day,
      ends_on: day,
    }),
  ),
  overrides: z.array(
    z.object({ feature_key: z.string(), value: z.unknown(), reason: text, expires_on: day }),
  ),
  packs: z.array(
    z.object({
      id: count,
      // Below 0 for the entry that takes a wrong top-up back.
      credits: z.number().nullable(),
      price: z.number().nullable(),
      currency: currency.nullable(),
      bought_on: z.iso.date(),
      expires_on: z.iso.date(),
      note: text,
    }),
  ),
  access: z.array(z.object({ brand_id: z.string(), model_id: z.string() })),
  seats: z.object({ allowed: count.nullable(), used: count, active: count, invited: count }),
  // Null dates: no contract is running, or (period_to alone) the allowance never starts again.
  credits: z.object({
    period_from: day,
    period_to: day,
    monthly: count,
    used: count,
    monthly_left: count,
    packs: count,
  }),
});
export type ClientRecord = z.output<typeof ClientRecord>;

export const readClients = (supabase: SupabaseClient, log: Logger) =>
  readCommercial(
    "admin_clients",
    ClientRows,
    log,
    async (deadline) => await supabase.rpc("admin_clients").retry(false).abortSignal(deadline),
  );

export const readClient = (supabase: SupabaseClient, id: string, log: Logger) =>
  readCommercial(
    "admin_client",
    ClientRecord,
    log,
    async (deadline) =>
      await supabase.rpc("admin_client", { p_org_id: id }).retry(false).abortSignal(deadline),
  );
