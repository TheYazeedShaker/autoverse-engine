import { describe, expect, it } from "vitest";
import sql from "../../../supabase/migrations/20261231490000_car_prices_writes.sql?raw";
import {
  PRICES_READ_MAX,
  type CarPriceReadFunctions,
  type CarPrices,
} from "./database.car-prices.types";
import { CAR_PRICE_WRITE_RPCS, type DatabaseFunctions } from "./database.types";

type All = CarPriceReadFunctions & Pick<DatabaseFunctions, (typeof CAR_PRICE_WRITE_RPCS)[number]>;
// `satisfies` keeps this list and the Args in step; the tests fail when the SQL differs.
const PARAMS = {
  admin_car_prices: ["p_model_id"],
  admin_set_trim_price: [
    "p_trim_id",
    "p_market_code",
    "p_expected_updated_at",
    "p_price_amount",
    "p_on_request",
    "p_is_official",
    "p_source_url",
    "p_seen_on",
    "p_trace_id",
  ],
  admin_remove_trim_price: ["p_trim_id", "p_market_code", "p_expected_updated_at", "p_trace_id"],
  admin_set_car_arabic_name: ["p_model_id", "p_name_ar", "p_expected_name_ar", "p_trace_id"],
} as const satisfies { [K in keyof All]: readonly (keyof All[K]["Args"])[] };

type Trim = CarPrices["trims"][number];
const FIELDS: Record<
  | keyof CarPrices
  | keyof CarPrices["markets"][number]
  | keyof Trim
  | keyof Trim["prices"][number]
  | keyof CarPrices["history"][number],
  true
> = {
  model_id: true,
  publish_state: true,
  name_en: true,
  name_ar: true,
  may_set_prices: true,
  may_set_name: true,
  markets: true,
  trims: true,
  history: true,
  market_code: true,
  currency: true,
  sold: true,
  id: true,
  prices: true,
  amount: true,
  on_request: true,
  is_official: true,
  source_url: true,
  seen_on: true,
  updated_at: true,
  trim_id: true,
  change: true,
  at: true,
  by: true,
};
const body = (name: string) => {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  return sql.slice(start, sql.indexOf("$fn$;", start));
};

describe("the functions of a car's prices", () => {
  it("are the migration's, with their parameters in order", () => {
    const created = [...sql.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/g)].map(
      ([, name, params]) => [name, (params ?? "").split(",").map((p) => p.trim().split(/\s+/)[0])],
    );
    expect(created).toEqual(Object.entries(PARAMS));
  });

  it("follow the write pattern: who may, rate limit, audit context, in that order", () => {
    for (const name of CAR_PRICE_WRITE_RPCS) {
      const fn = body(name);
      const at = [
        name === "admin_set_car_arabic_name"
          ? "from app_auth.require_staff('catalogue', 'w')"
          : "app_auth.require_price_setter()",
        "perform app_auth.take_staff_write();",
        "perform app_auth.audit_context(p_trace_id);",
        "raise exception",
      ].map((step) => fn.indexOf(step));
      expect(at.includes(-1), name).toBe(false);
      expect(
        [...at].sort((a, b) => a - b),
        name,
      ).toEqual(at);
      expect(fn).toContain("language plpgsql volatile security definer set search_path = ''");
    }
  });

  it("answer with the fields the types name, and no more of the history than they say", () => {
    for (const key of Object.keys(FIELDS))
      expect(body("admin_car_prices"), key).toContain(`'${key}'`);
    expect(body("admin_car_prices")).toContain(`limit ${PRICES_READ_MAX}`);
  });
});
