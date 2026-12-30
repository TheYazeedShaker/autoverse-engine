// What a client's contract, charges, exceptions and top-ups start from, and what a change does to the client
// (supabase/migrations/20261231390000_contracts_edit.sql). The writes are in database.types.ts, with admin-mutate's
// others.

import type { AccountsCurrency, ContractRecord } from "./database.commercial-reads.types";
import type { ChargeKind, ClientUse, ContractStatusToSet, Json } from "./database.types";

/** Longest texts, as the database checks them. */
export const CONTRACT_LENGTHS = {
  notes: 2000,
  charge: 200,
  exception_reason: 500,
  topup_note: 500,
  topup_reason: 400,
} as const;
export const TOPUP_TOKENS_MAX = 100_000_000;
export const CHARGE_QUANTITY_MAX = 99_999;
export const CHARGE_KINDS = [
  "configurator",
  "addon",
  "production",
] as const satisfies readonly ChargeKind[];
export const CONTRACT_STATUSES_TO_SET = [
  "trial",
  "active",
  "past_due",
  "paused",
] as const satisfies readonly ContractStatusToSet[];

export interface ChargeToEdit {
  id: number;
  kind: ChargeKind;
  ref: string | null;
  label: string | null;
  quantity: number;
  /** null too for who may not see amounts: `priced` says whether there is one, and then only the owner changes it. */
  unit_price: number | null;
  priced: boolean;
  recurring: boolean;
  starts_on: string | null;
  ends_on: string | null;
  /** On an invoice: only its last day can change, and it stays. */
  invoiced: boolean;
}

export interface ExceptionToEdit {
  key: string;
  value: Json;
  reason: string | null;
  expires_on: string | null;
  /** Its last day has passed: the row is kept, and saving it again starts it again. */
  ended: boolean;
}

export interface TopupToEdit {
  id: number;
  /** Below 0 for a correction. */
  tokens: number;
  left: number;
  price: number | null;
  currency: AccountsCurrency;
  bought_on: string;
  expires_on: string;
  note: string | null;
  /** The wrong top-up that this entry takes back. */
  corrects: number | null;
  invoiced: boolean;
}

export interface FeatureToEdit {
  key: string;
  product_key: string;
  label: string;
  kind: "flag" | "number" | "choice";
  choices: string[] | null;
  help: string | null;
  plan_value: Json;
}

export interface ContractToEdit {
  /** Goes back with every change: PT409 if anything here changed meanwhile. */
  state: string;
  today: string;
  client: { id: string; name: string; currency: AccountsCurrency; archived: boolean };
  may: { contract: boolean; amount: boolean; exceptions: boolean; topups: boolean };
  /** The one that isn't over; null for none. */
  contract: (ContractRecord & { notes_withheld: boolean }) | null;
  use: ClientUse;
  charges: ChargeToEdit[];
  exceptions: ExceptionToEdit[];
  /** null for who may not change prices. */
  topups: TopupToEdit[] | null;
  topups_open: boolean;
  plans: {
    id: string;
    name: string;
    active: boolean;
    price_monthly: number | null;
    price_yearly: number | null;
    currency: AccountsCurrency;
  }[];
  features: FeatureToEdit[];
  defaults: Record<string, Json> | null;
}

export interface ContractEditReadFunctions {
  admin_contract_to_edit: { Args: { p_org_id: string }; Returns: ContractToEdit };
}
