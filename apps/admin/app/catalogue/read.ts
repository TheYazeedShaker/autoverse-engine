import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../../lib/auth/config";
import { askCars, askLinks } from "../../lib/cars/answers";
import type { Logger } from "../../lib/log";

// Read but not shown, because today it is the showroom's display data and not a fact about the car: whether
// a car is coming soon, its Enhanced link and fuel, and what an option costs or whether it can be ordered.
//
// The Cars pages' two reads (20261231100000_catalogue_reads.sql), as the signed-in person, each with a
// deadline and no retry. The database checks the role. The types are packages/engine-core's CatalogueCars and CatalogueCar.
//
// Logs carry an outcome, a code and a count: never a car.

const text = z.string();
const maybe = z.string().nullable();
const number = z.number().nullable();
const publishState = z.enum(["draft", "ready", "published"]);
const https = z
  .string()
  .regex(/^https:\/\//)
  .nullable()
  .catch(null);

const Car = z.object({
  id: text,
  name_en: text,
  name_ar: text,
  brand_slug: text,
  brand_name: text,
  year: number,
  badge_label: maybe,
  body_type: maybe,
  fuel: maybe,
  order_index: z.number(),
  publish_state: publishState,
  sale_status: z.enum(["on_sale", "coming_soon"]),
});

/** Without 20261231130000 the database doesn't say, and every price it has is official. */
const official = z.boolean().default(true);
const PriceFrom = z.object({
  market_code: text,
  currency: text,
  amount: z.number(),
  is_official: official,
});
export type PriceFrom = z.output<typeof PriceFrom>;

const ListedCar = Car.extend({
  trims: z.number(),
  colours: number.default(null),
  interiors: number.default(null),
  /** A market can be here twice: its lowest official price, and its lowest one that isn't. */
  prices_from: z.array(PriceFrom),
});
export type ListedCar = z.output<typeof ListedCar>;

export const CarsAnswer = z.object({ cars: z.array(ListedCar) });
export type CarsAnswer = z.output<typeof CarsAnswer>;

const Price = z.object({ market_code: text, amount: number, on_request: z.boolean() });
export type Price = z.output<typeof Price>;
const TrimPrice = Price.extend({
  is_official: official,
  source_url: https.default(null),
  seen_on: maybe.default(null),
});
export type TrimPrice = z.output<typeof TrimPrice>;

const stats = {
  seats: number,
  accel_0_100_s: number,
  power_hp: number,
  top_speed_kph: number,
  torque_nm: number,
};
export type Stats = { [K in keyof typeof stats]: number | null };

const Trim = z.object({
  id: text,
  name_en: text,
  name_ar: text,
  publish_state: publishState,
  fuel: maybe,
  drive: maybe,
  ...stats,
  prices: z.array(TrimPrice),
});
export type Trim = z.output<typeof Trim>;

export const OPTION_KINDS = [
  "exterior_color",
  "interior_color",
  "wheel",
  "interior_theme",
  "package",
] as const;

const hex = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/)
  .nullable();
const Option = z.object({
  id: text,
  kind: z.enum(OPTION_KINDS),
  name_en: text,
  name_ar: text,
  swatch_hex: hex,
  swatch_hex_2: hex,
  all_trims: z.boolean(),
  trim_ids: z.array(text),
  selectable: z.boolean(),
  unavailable_reason_en: maybe,
  prices: z.array(Price),
});
export type Option = z.output<typeof Option>;

const SpecTab = z.object({
  id: text,
  title_en: text,
  groups: z.array(
    z.object({
      id: text,
      title_en: text,
      note_en: maybe,
      rows: z.array(
        z.object({
          id: text,
          key_en: text,
          key_ar: text,
          value_en: maybe,
          value_ar: maybe,
          trim_values: z.record(text, z.object({ en: text, ar: text })).nullable(),
        }),
      ),
    }),
  ),
});
export type SpecTab = z.output<typeof SpecTab>;

const Picture = z.object({
  id: text,
  kind: z.enum(["render", "image"]),
  view_key: maybe,
  width: number,
  height: number,
  trim_id: maybe,
  published: z.boolean(),
});
export type Picture = z.output<typeof Picture>;

export const CarAnswer = Car.extend({
  ...stats,
  fuel_category: maybe,
  drive: maybe,
  transmission: maybe,
  efficiency_label_en: maybe,
  efficiency_value: maybe,
  enhanced_url: https,
  asset_base_path: maybe,
  markets: z.array(z.object({ market_code: text, currency: text })),
  trims: z.array(Trim),
  options: z.array(Option),
  specs: z.array(SpecTab),
  pictures: z.array(Picture),
  settings: z
    .object({ version: z.number(), saved_at: text, document: z.record(text, z.unknown()) })
    .nullable(),
});
export type CarAnswer = z.output<typeof CarAnswer>;

/** A car as today's configurator has it, a row for each market side, the main one first. */
const CarLinks = z.array(
  z.object({
    model_id: text,
    market_code: maybe,
    markets: z.array(text).optional(),
    /** The ids today's configurator, its analytics and its health checks know the car by. */
    brand_key: text,
    model_key: text,
    brand_name: text,
    model_name: text,
  }),
);
export type CarLink = z.output<typeof CarLinks>[number];

const SideSettings = z.object({
  saved_at: text,
  document: z.record(text, z.unknown()),
  turns: z.array(z.object({ trim: maybe, pictures: number.catch(null) })),
  ambient: maybe,
});
export type SideSettings = z.output<typeof SideSettings>;

const CarSides = z.object({
  cars: z.array(
    z.object({
      model_id: text,
      /** The markets whose showroom has the car; null when nobody can say. */
      showroom: z.array(text).nullable(),
      sides: z.array(
        z.object({
          brand_key: text,
          market_code: maybe,
          markets: z.array(text).optional(),
          is_main: z.boolean(),
          frames_url: maybe,
          /** Only when one car was asked for; null when this side has none. */
          settings: SideSettings.nullable().optional(),
        }),
      ),
    }),
  ),
});
export type CarSides = z.output<typeof CarSides>["cars"][number];

/** missing: the database doesn't have the function yet. not_found: no such car. */
export type ReadFailure = { kind: "missing" | "refused" | "failed" | "not_found" };
export type Read<T> = { kind: "ok"; data: T } | ReadFailure;

const FAILURES: Record<string, ReadFailure["kind"]> = {
  PGRST202: "missing",
  "42501": "refused",
  PT404: "not_found",
};

function settle<T>(
  read: string,
  schema: z.ZodType<T>,
  answer: { data: unknown; error: { code?: string } | null },
  log: Logger,
): Read<T> {
  if (answer.error) {
    const kind = FAILURES[answer.error.code ?? ""] ?? "failed";
    log(kind === "failed" ? "error" : "warn", "catalogue_read_failed", {
      read,
      reason: kind,
      code: answer.error.code || "none",
    });
    return { kind };
  }
  const parsed = schema.safeParse(answer.data);
  if (parsed.success) return { kind: "ok", data: parsed.data };
  log("error", "catalogue_read_failed", { read, reason: "shape" });
  return { kind: "failed" };
}

function threw(read: string, err: unknown, log: Logger): ReadFailure {
  const reason = err instanceof Error ? err.name : "unknown";
  log("error", "catalogue_read_failed", { read, reason });
  return { kind: "failed" };
}

export const readCars = cache(
  async (supabase: SupabaseClient, log: Logger): Promise<Read<CarsAnswer>> => {
    try {
      const answer = await askCars(supabase);
      const read = settle("cars", CarsAnswer, answer, log);
      if (read.kind === "ok") log("info", "catalogue_read", { cars: read.data.cars.length });
      return read;
    } catch (err) {
      return threw("cars", err, log);
    }
  },
);

export async function readCar(
  supabase: SupabaseClient,
  id: string,
  log: Logger,
): Promise<Read<CarAnswer>> {
  try {
    const answer = await supabase
      .rpc("admin_catalogue_car", { p_model_id: id })
      .retry(false)
      .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
    return settle("car", CarAnswer, answer, log);
  } catch (err) {
    return threw("car", err, log);
  }
}

/** Where the cars are in today's configurator, and so which markets each is in: all of them, or one. */
export const readLinks = cache(
  async (supabase: SupabaseClient, id: string | null, log: Logger): Promise<Read<CarLink[]>> => {
    try {
      const answer = id
        ? await supabase
            .rpc("admin_catalogue_links", { p_model_id: id })
            .retry(false)
            .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS))
        : await askLinks(supabase);
      return settle("links", CarLinks, answer, log);
    } catch (err) {
      return threw("links", err, log);
    }
  },
);

/** Each car's market sides and whether the showroom has it: all of them, or one with its settings. */
export const readSides = cache(
  async (supabase: SupabaseClient, id: string | null, log: Logger): Promise<Read<CarSides[]>> => {
    try {
      const answer = await supabase
        .rpc("admin_catalogue_sides", id ? { p_model_id: id } : {})
        .retry(false)
        .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
      const read = settle("sides", CarSides, answer, log);
      return read.kind === "ok" ? { kind: "ok", data: read.data.cars } : read;
    } catch (err) {
      return threw("sides", err, log);
    }
  },
);

/** Why a car's market stays, and a brand's, as the database says it (packages/engine-core names them too). */
export const CAR_MARKET_KEEPERS = ["own_market", "prices", "brochure"] as const;
export const BRAND_MARKET_KEEPERS = [
  "cars",
  "live",
  "prices",
  "stock",
  "brochures",
  "leads",
  "consent",
  "settings",
] as const;
export type CarMarketKeeper = (typeof CAR_MARKET_KEEPERS)[number];
export type BrandMarketKeeper = (typeof BRAND_MARKET_KEEPERS)[number];

export const CarMarketsAnswer = z.object({
  model_id: text,
  brand_id: text,
  markets: z.array(
    z.object({
      market_code: text,
      configurator_id: maybe,
      kept_by: z.array(z.enum(CAR_MARKET_KEEPERS)),
    }),
  ),
  configurators: z.array(
    z.object({
      id: text,
      brand_key: text,
      model_key: text,
      is_main: z.boolean(),
      own_market: maybe,
    }),
  ),
  brand_markets: z.array(text),
});

/** One car's markets, what serves each and what keeps it (20261231220000_car_markets_writes.sql). */
export async function readCarMarkets(
  supabase: SupabaseClient,
  id: string,
  log: Logger,
): Promise<Read<CarMarkets>> {
  try {
    const answer = await supabase
      .rpc("admin_car_markets", { p_model_id: id })
      .retry(false)
      .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
    return settle("car_markets", CarMarketsAnswer, answer, log);
  } catch (err) {
    return threw("car_markets", err, log);
  }
}

export type CarMarkets = z.output<typeof CarMarketsAnswer>;

const KeptPrice = z.object({
  market_code: text,
  amount: z.number().nullable(),
  on_request: z.boolean(),
  source_url: https,
  seen_on: maybe,
});
export const CarPricesAnswer = z.object({
  model_id: text,
  publish_state: publishState,
  name_en: text,
  name_ar: text,
  may_set_prices: z.boolean(),
  may_set_name: z.boolean(),
  markets: z.array(z.object({ market_code: text, currency: text, sold: z.boolean() })),
  trims: z.array(
    z.object({
      id: text,
      name_en: text,
      prices: z.array(KeptPrice.extend({ is_official: z.boolean(), updated_at: text })),
    }),
  ),
  history: z.array(
    KeptPrice.extend({
      id: text,
      trim_id: text,
      is_official: z.boolean().nullable(),
      change: z.enum(["insert", "update", "delete"]),
      at: text,
      by: maybe,
    }),
  ),
});
export type CarPrices = z.output<typeof CarPricesAnswer>;

/** One car's prices with every earlier one, and its names (20261231490000_car_prices_writes.sql). */
export async function readCarPrices(
  supabase: SupabaseClient,
  id: string,
  log: Logger,
): Promise<Read<CarPrices>> {
  try {
    const answer = await supabase
      .rpc("admin_car_prices", { p_model_id: id })
      .retry(false)
      .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
    return settle("car_prices", CarPricesAnswer, answer, log);
  } catch (err) {
    return threw("car_prices", err, log);
  }
}

export const BrandMarketsAnswer = z.object({
  brand_id: text,
  markets: z.array(
    z.object({
      market_code: text,
      currency: text,
      locale: text,
      live: z.boolean(),
      updated_at: text,
      kept_by: z.array(z.enum(BRAND_MARKET_KEEPERS)),
    }),
  ),
});

export type BrandMarkets = z.output<typeof BrandMarketsAnswer>;

/** One brand's markets and what keeps each. */
export async function readBrandMarkets(
  supabase: SupabaseClient,
  id: string,
  log: Logger,
): Promise<Read<BrandMarkets>> {
  try {
    const answer = await supabase
      .rpc("admin_brand_markets", { p_brand_id: id })
      .retry(false)
      .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
    return settle("brand_markets", BrandMarketsAnswer, answer, log);
  } catch (err) {
    return threw("brand_markets", err, log);
  }
}
