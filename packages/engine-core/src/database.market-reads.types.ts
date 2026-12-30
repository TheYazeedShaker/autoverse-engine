// What the two reads of markets return (supabase/migrations/20261231220000_car_markets_writes.sql), for staff
// who read the catalogue area. Their writes are in database.types.ts, with admin-mutate's others.

/** Why a car's market can't be removed. own_market: today's admin gives it to a configurator of the car. */
export const CAR_MARKET_KEEPERS = ["own_market", "prices", "brochure"] as const;
export type CarMarketKeeper = (typeof CAR_MARKET_KEEPERS)[number];

/** Why a brand's market can't be removed. */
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
export type BrandMarketKeeper = (typeof BRAND_MARKET_KEEPERS)[number];

export interface CarMarkets {
  model_id: string;
  brand_id: string;
  markets: {
    market_code: string;
    /** Null: sold there without a configurator. */
    configurator_id: string | null;
    /** Empty: it may be removed. A brochure the showcase draws from its own files isn't known here. */
    kept_by: CarMarketKeeper[];
  }[];
  configurators: {
    id: string;
    brand_key: string;
    model_key: string;
    is_main: boolean;
    /** In today's admin; null when nobody has said. */
    own_market: string | null;
  }[];
  /** Where the brand is sold: the markets a car of it can be in. */
  brand_markets: string[];
}

export interface BrandMarkets {
  brand_id: string;
  markets: {
    market_code: string;
    currency: string;
    locale: string;
    live: boolean;
    /** Sent back when it is removed, exactly as it came. */
    updated_at: string;
    kept_by: BrandMarketKeeper[];
  }[];
}

export interface MarketReadFunctions {
  admin_car_markets: { Args: { p_model_id: string }; Returns: CarMarkets };
  admin_brand_markets: { Args: { p_brand_id: string }; Returns: BrandMarkets };
}
