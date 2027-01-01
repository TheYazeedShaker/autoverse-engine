import { readNumber } from "../../clients/contract-rules";
import { pricesCopy } from "./copy";

// What the forms check before they ask. Apart from contract.ts, so the browser doesn't load the schemas. The
// database's own rules (20261231490000_car_prices_writes.sql); it checks them again.

const bad = pricesCopy.form.bad;

/** At least one Arabic letter: a name without one is the English name, which shows already. */
export const isArabic = (name: string) =>
  name.length <= 120 && /[\u0621-\u064a\u0671-\u06d3]/.test(name);

export const LINK_MAX = 2048;
/** A website's page: https, a name and no user, port or number for a host. */
export const LINK = /^https:\/\/([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}([/?#][^\s"<>]*)?$/i;

export interface PriceForm {
  onRequest: boolean;
  amount: string;
  /** "": not chosen yet. */
  official: "" | "yes" | "no";
  link: string;
  seen: string;
}
export type PriceErrors = Partial<Record<"amount" | "official" | "link" | "seen", string>>;
export type PriceValues =
  | { on_request: true; amount: null; is_official: true; source_url: null; seen_on: null }
  | {
      on_request: false;
      amount: number;
      is_official: boolean;
      source_url: string | null;
      seen_on: string;
    };

/** What was typed, ready to send, or what is wrong with it. */
export function readPrice(
  form: PriceForm,
  today: string,
): { values: PriceValues; errors: null } | { values: null; errors: PriceErrors } {
  if (form.onRequest)
    return {
      values: {
        on_request: true,
        amount: null,
        is_official: true,
        source_url: null,
        seen_on: null,
      },
      errors: null,
    };
  const amount = readNumber(form.amount, 2);
  const link = form.link.trim();
  const errors: PriceErrors = {};
  if (!amount) errors.amount = bad.amount;
  if (!form.official) errors.official = bad.official;
  if (link ? link.length > LINK_MAX || !LINK.test(link) : form.official === "no")
    errors.link = link ? bad.link : bad.linkNeeded;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.seen) || form.seen > today || form.seen < "2000-01-01")
    errors.seen = bad.seen;
  return !amount || Object.keys(errors).length > 0
    ? { values: null, errors }
    : {
        values: {
          on_request: false,
          amount,
          is_official: form.official === "yes",
          source_url: link || null,
          seen_on: form.seen,
        },
        errors: null,
      };
}
