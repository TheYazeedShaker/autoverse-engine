// What the Cars pages' reads return (A12: supabase/migrations/20261231100000_catalogue_reads.sql). Their
// arguments and area are in database.read-rpcs.types.ts, with every other staff read.
//
// Drafts are included; deleted cars and brands are not. Where the caller may not see amounts, every
// price is null and `money_withheld` is true (D7 rule 1).

import type { PublishState, SaleStatus } from "./database.types";

export interface CatalogueCarRow {
  id: string;
  slug: string;
  name_en: string;
  name_ar: string;
  brand_slug: string;
  brand_name: string;
  year: number | null;
  badge_label: string | null;
  /** The registry's English words, not its keys. */
  body_type: string | null;
  fuel: string | null;
  order_index: number;
  publish_state: PublishState;
  sale_status: SaleStatus;
  /** The live configurator has this car. */
  in_configurator: boolean;
}

export interface CataloguePrice {
  market_code: string;
  /** Null exactly when on_request. */
  amount: number | null;
  on_request: boolean;
}

export interface CatalogueCars {
  money_withheld: boolean;
  /** By brand name, then the car's order. */
  cars: (CatalogueCarRow & {
    trims: number;
    /** The lowest trim price in each market; null when withheld. */
    prices_from: { market_code: string; currency: string; amount: number }[] | null;
  })[];
}

/** The figures a car has, and a trim may have its own of (null: the car's). */
export interface CatalogueStats {
  seats: number | null;
  accel_0_100_s: number | null;
  power_hp: number | null;
  top_speed_kph: number | null;
  torque_nm: number | null;
}

export interface CatalogueTrim extends CatalogueStats {
  id: string;
  name_en: string;
  name_ar: string;
  publish_state: PublishState;
  fuel: string | null;
  drive: string | null;
  prices: CataloguePrice[] | null;
}

export interface CatalogueOption {
  id: string;
  kind: "exterior_color" | "interior_color" | "wheel" | "interior_theme" | "package";
  name_en: string;
  name_ar: string;
  swatch_hex: string | null;
  swatch_hex_2: string | null;
  all_trims: boolean;
  /** Empty when all_trims. */
  trim_ids: string[];
  selectable: boolean;
  unavailable_reason_en: string | null;
  prices: CataloguePrice[] | null;
}

export interface CatalogueSpecRow {
  id: string;
  key_en: string;
  key_ar: string;
  scope: "all_trims" | "per_trim";
  value_en: string | null;
  value_ar: string | null;
  /** By trim id, when per_trim. */
  trim_values: Record<string, unknown> | null;
}

export interface CatalogueSpecTab {
  id: string;
  title_en: string;
  title_ar: string;
  groups: {
    id: string;
    title_en: string;
    title_ar: string;
    note_en: string | null;
    rows: CatalogueSpecRow[];
  }[];
}

export interface CataloguePicture {
  id: string;
  kind: "render" | "image";
  view_key: string | null;
  width: number | null;
  height: number | null;
  trim_id: string | null;
  published: boolean;
}

export interface CatalogueCar extends CatalogueCarRow, CatalogueStats {
  money_withheld: boolean;
  fuel_category: string | null;
  drive: string | null;
  transmission: string | null;
  efficiency_label_en: string | null;
  efficiency_label_ar: string | null;
  efficiency_value: string | null;
  enhanced_url: string | null;
  asset_base_path: string | null;
  markets: { market_code: string; currency: string }[];
  trims: CatalogueTrim[];
  /** By kind, then their order. */
  options: CatalogueOption[];
  specs: CatalogueSpecTab[];
  /** Renders and images only, at most 200. */
  pictures: CataloguePicture[];
  /** The newest configurator document, without its colours, interiors, trims, folders, fonts and icons. */
  settings: { version: number; saved_at: string; document: Record<string, unknown> } | null;
}

export interface CatalogueReadFunctions {
  admin_catalogue_cars: { Args: Record<never, never>; Returns: CatalogueCars };
  admin_catalogue_car: { Args: { p_model_id: string }; Returns: CatalogueCar };
}
