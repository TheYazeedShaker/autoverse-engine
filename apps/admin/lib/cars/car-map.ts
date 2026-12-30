import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { cache } from "react";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../auth/config";
import type { StaffMember } from "../auth/decide";
import { requestLogger, serverClient } from "../auth/server";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../flags";
import type { Logger } from "../log";
import { mayRead, rowsOf } from "../overview/read";
import { ALL_MARKETS, MARKET_COOKIE, readChoice } from "../shell/market-choice";
import { readMarkets } from "../shell/markets";
import { marketsOf, type CatalogueCar, type CarSide } from "./directory";

// Which market each of the configurator's cars is sold in, and which catalogue car it is: what lets the
// figures, kept by the configurator's own ids, follow the top bar's market and link to the Catalogue.
// Two reads of the catalogue area (public.admin_catalogue_links and admin_catalogue_cars); a role that reads
// the figures but not the Catalogue (finance) has the analytics area's own, admin_analytics_cars, which says
// the market and the names and no more. Read once for each request; nothing is read again until somebody asks.

export type CarMap =
  /** opens: the role may open the Catalogue's pages, so its names can be links. */
  | { state: "ok"; sides: CarSide[]; cars: CatalogueCar[]; opens: boolean }
  /** hidden: the role may not know where a car is sold. failed: it couldn't be read, or holds no car yet. */
  | { state: "hidden" | "failed" };

/** PostgREST's own row cap: a full answer may have been cut, and a missing car would lose its figures. */
const ROWS = 1000;

const Sides = z
  .array(
    z.object({
      model_id: z.string(),
      market_code: z.string().nullable(),
      markets: z.array(z.string()).optional(),
      brand_key: z.string(),
      model_key: z.string(),
      brand_name: z.string(),
      model_name: z.string(),
    }),
  )
  .max(ROWS - 1);
const Cars = z.object({
  cars: z.array(
    z.object({
      id: z.string(),
      name_en: z.string(),
      brand_slug: z.string(),
      brand_name: z.string(),
    }),
  ),
});

const AnalyticsCars = z
  .array(
    z.object({
      brand_key: z.string(),
      model_key: z.string(),
      market_code: z.string().nullable(),
      markets: z.array(z.string()).optional(),
      car_id: z.string(),
      car_name: z.string(),
      brand_slug: z.string(),
      brand_name: z.string(),
    }),
  )
  .max(ROWS - 1);

/** The same map for somebody who can't open the Catalogue; hidden while the database has no such read. */
async function readAnalyticsCars(
  supabase: SupabaseClient,
  staff: StaffMember,
  log: Logger,
): Promise<CarMap> {
  const allowed = await mayRead(supabase, staff, "analytics", log);
  if (allowed === null) return { state: "failed" };
  if (!allowed) return { state: "hidden" };
  const rows = await rowsOf<z.output<typeof AnalyticsCars>, "missing">(
    "analytics_cars",
    AnalyticsCars,
    log,
    async () =>
      await supabase
        .rpc("admin_analytics_cars")
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
    "missing",
  );
  if (rows === "missing") return { state: "hidden" };
  if (!rows || rows.length === 0) return { state: "failed" };
  return {
    state: "ok",
    opens: false,
    cars: [],
    sides: rows.map((r) => ({
      id: r.car_id,
      brandKey: r.brand_key,
      modelKey: r.model_key,
      markets: marketsOf(r),
      brandName: r.brand_name,
      modelName: r.car_name,
      brand: { slug: r.brand_slug, name: r.brand_name },
    })),
  };
}

export async function readCarMap(
  supabase: SupabaseClient,
  staff: StaffMember,
  log: Logger,
): Promise<CarMap> {
  const allowed = await mayRead(supabase, staff, "catalogue", log);
  if (allowed === null) return { state: "failed" };
  if (!allowed) return readAnalyticsCars(supabase, staff, log);
  const [sides, listed] = await Promise.all([
    rowsOf<z.output<typeof Sides>, "missing">(
      "car_markets",
      Sides,
      log,
      async () =>
        await supabase
          .rpc("admin_catalogue_links")
          .retry(false)
          .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
      "missing",
    ),
    rowsOf<z.output<typeof Cars>, "missing">(
      "cars",
      Cars,
      log,
      async () =>
        await supabase
          .rpc("admin_catalogue_cars")
          .retry(false)
          .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS)),
      "missing",
    ),
  ]);
  if (!sides || sides === "missing" || sides.length === 0) return { state: "failed" };
  // Without the list the markets still work; only the brands' links go.
  const cars = listed && listed !== "missing" ? listed.cars : [];
  const byId = new Map(cars.map((c) => [c.id, c]));
  return {
    state: "ok",
    opens: true,
    cars: cars.map((c) => ({
      id: c.id,
      name: c.name_en,
      brand: { slug: c.brand_slug, name: c.brand_name },
    })),
    sides: sides.map((s) => {
      const car = byId.get(s.model_id);
      return {
        id: s.model_id,
        brandKey: s.brand_key,
        modelKey: s.model_key,
        markets: marketsOf(s),
        brandName: s.brand_name,
        modelName: s.model_name,
        brand: car ? { slug: car.brand_slug, name: car.brand_name } : null,
      };
    }),
  };
}

/** The request's car map, and the market chosen in the top bar (null: all of them). */
export const requestCars = cache(
  async (staff: StaffMember): Promise<{ map: CarMap; market: string | null; linked: boolean }> => {
    const [supabase, log] = [await serverClient(), await requestLogger()];
    const cookie = (await cookies()).get(MARKET_COOKIE)?.value;
    const [map, markets, cataloguePage] = await Promise.all([
      readCarMap(supabase, staff, log),
      // The shell checks the choice against the markets; the same check here, only when there is one.
      cookie && !cookie.endsWith(`.${ALL_MARKETS}`) ? readMarkets(supabase, log) : null,
      isFlagEnabled(FLAGS.adminCars, ADMIN_DISTINCT_ID),
    ]);
    const choice = readChoice(cookie, staff.userId, markets);
    return {
      map,
      market: choice === ALL_MARKETS ? null : choice,
      // A link to a page that isn't switched on would lead nowhere.
      linked: map.state === "ok" && map.opens && cataloguePage,
    };
  },
);
