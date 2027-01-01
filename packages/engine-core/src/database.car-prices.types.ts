// What the read of a car's prices returns (supabase/migrations/20261231490000_car_prices_writes.sql), for staff
// who read the catalogue area. Its writes are in database.types.ts, with admin-mutate's others.

/** How many changes the read gives, newest first. */
export const PRICES_READ_MAX = 200;

interface Price {
  market_code: string;
  /** In the market's currency; null exactly when `on_request`. */
  amount: number | null;
  on_request: boolean;
}

export interface CarPrices {
  model_id: string;
  publish_state: "draft" | "ready" | "published";
  name_en: string;
  /** The same as `name_en` when it has no Arabic name: the English one stands in. */
  name_ar: string;
  /** The owner and operations. */
  may_set_prices: boolean;
  /** Who changes the catalogue. */
  may_set_name: boolean;
  markets: {
    market_code: string;
    currency: string;
    /** False: the car isn't sold there any more, and it has or had a price. */
    sold: boolean;
  }[];
  trims: {
    id: string;
    name_en: string;
    prices: (Price & {
      /** False: for staff only, never shown to a visitor. */
      is_official: boolean;
      source_url: string | null;
      seen_on: string | null;
      /** Sent back with a change, exactly as it came. */
      updated_at: string;
    })[];
  }[];
  /** The price after the change; for a delete, the price that was removed. */
  history: (Price & {
    id: string;
    trim_id: string;
    /** Null: a change from before this was recorded. */
    is_official: boolean | null;
    source_url: string | null;
    seen_on: string | null;
    change: "insert" | "update" | "delete";
    at: string;
    /** Null: it was imported, or the person has no name. */
    by: string | null;
  })[];
}

export interface CarPriceReadFunctions {
  admin_car_prices: { Args: { p_model_id: string }; Returns: CarPrices };
}
