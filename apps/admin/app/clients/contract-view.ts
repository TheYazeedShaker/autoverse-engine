import type { ContractToEdit } from "./contract-read";

// What each form needs of a client's contract, and no more: it goes to the browser. Apart from the forms, because the
// page's server calls these.

const currencyOf = ({ contract, client }: ContractToEdit) => contract?.currency ?? client.currency;

export const chargeEdit = (e: ContractToEdit) => ({
  client: e.client,
  state: e.state,
  may: e.may,
  features: [],
  currency: currencyOf(e),
});
export type ChargeEdit = ReturnType<typeof chargeEdit>;

export const exceptionEdit = ({ client, state, features }: ContractToEdit) => ({
  client,
  state,
  features,
});
export type ExceptionEdit = ReturnType<typeof exceptionEdit>;

export const topupEdit = (e: ContractToEdit) => ({
  client: e.client,
  state: e.state,
  features: e.features,
  defaults: e.defaults,
  today: e.today,
  topups_open: e.topups_open,
  currency: currencyOf(e),
});
export type TopupEdit = ReturnType<typeof topupEdit>;
export type Topup = NonNullable<ContractToEdit["topups"]>[number];

/** What is left of a top-up's price, after what was taken back of it. */
export const paidLeft = (t: Topup, all: readonly Topup[]) =>
  [t, ...all.filter((c) => c.corrects === t.id)].reduce(
    (sum, x) => sum + Math.round((x.price ?? 0) * 100),
    0,
  ) / 100;
