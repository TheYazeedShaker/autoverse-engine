import { describe, expect, it } from "vitest";
import sql from "../../../supabase/migrations/20261231220000_car_markets_writes.sql?raw";
import {
  BRAND_MARKET_KEEPERS,
  CAR_MARKET_KEEPERS,
  type BrandMarkets,
  type CarMarkets,
  type MarketReadFunctions,
} from "./database.market-reads.types";
import { MARKET_WRITE_RPCS, type DatabaseFunctions } from "./database.types";

type All = MarketReadFunctions & Pick<DatabaseFunctions, (typeof MARKET_WRITE_RPCS)[number]>;
// `satisfies` keeps this list and the Args in step; the tests fail when the SQL differs.
const PARAMS = {
  admin_car_markets: ["p_model_id"],
  admin_brand_markets: ["p_brand_id"],
  admin_add_car_market: ["p_model_id", "p_market_code", "p_configurator_id", "p_trace_id"],
  admin_set_car_market_configurator: [
    "p_model_id",
    "p_market_code",
    "p_expected_configurator_id",
    "p_configurator_id",
    "p_trace_id",
  ],
  admin_remove_car_market: [
    "p_model_id",
    "p_market_code",
    "p_expected_configurator_id",
    "p_trace_id",
  ],
  admin_add_brand_market: ["p_brand_id", "p_market_code", "p_currency", "p_locale", "p_trace_id"],
  admin_remove_brand_market: ["p_brand_id", "p_market_code", "p_expected_updated_at", "p_trace_id"],
} as const satisfies { [K in keyof All]: readonly (keyof All[K]["Args"])[] };

const CAR: Record<keyof CarMarkets | keyof CarMarkets["markets"][number], true> = {
  model_id: true,
  brand_id: true,
  markets: true,
  configurators: true,
  brand_markets: true,
  market_code: true,
  configurator_id: true,
  kept_by: true,
};
const SIDE: Record<keyof CarMarkets["configurators"][number], true> = {
  id: true,
  brand_key: true,
  model_key: true,
  is_main: true,
  own_market: true,
};
const BRAND: Record<keyof BrandMarkets | keyof BrandMarkets["markets"][number], true> = {
  brand_id: true,
  markets: true,
  market_code: true,
  currency: true,
  locale: true,
  live: true,
  updated_at: true,
  kept_by: true,
};
const body = (name: string) => {
  const start = sql.indexOf(`create or replace function ${name}(`);
  return sql.slice(start, sql.indexOf("$fn$;", start));
};

describe("the markets' functions", () => {
  it("are the migration's, with their parameters in order", () => {
    const created = [...sql.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/g)].map(
      ([, name, params]) => [name, (params ?? "").split(",").map((p) => p.trim().split(/\s+/)[0])],
    );
    expect(created).toEqual(Object.entries(PARAMS));
  });

  it("follow the write pattern: catalogue area, rate limit, audit context, in that order", () => {
    for (const name of MARKET_WRITE_RPCS) {
      const fn = body(`public.${name}`);
      const at = [
        "from app_auth.require_staff('catalogue', 'w')",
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

  it("answer with the fields and the reasons the types name", () => {
    for (const key of Object.keys({ ...CAR, ...SIDE }))
      expect(body("public.admin_car_markets"), key).toContain(`'${key}'`);
    for (const key of Object.keys(BRAND))
      expect(body("public.admin_brand_markets"), key).toContain(`'${key}'`);
    const reasons = (name: string) => [
      ...new Set([...body(name).matchAll(/then '(\w+)' end/g)].map((m) => m[1])),
    ];
    expect(reasons("app_auth.car_markets_kept")).toEqual([...CAR_MARKET_KEEPERS]);
    expect(reasons("app_auth.brand_markets_kept")).toEqual([...BRAND_MARKET_KEEPERS]);
  });
});
