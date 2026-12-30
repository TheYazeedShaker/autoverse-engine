// What the Cars pages' reads return (A12: supabase/migrations/20261231100000_catalogue_reads.sql). Their
// arguments and area are in database.read-rpcs.types.ts, with every other staff read.
//
// Drafts are included; deleted cars and brands are not. Prices are the cars' public ones, for everyone who
// reads the catalogue.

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

/** A trim's price also says where it came from. */
export interface CatalogueTrimPrice extends CataloguePrice {
  /** False: seen somewhere other than the maker's or its distributor's own page. For staff only. */
  is_official: boolean;
  /** Both are set when it isn't official. */
  source_url: string | null;
  seen_on: string | null;
}

export interface CatalogueCars {
  /** By brand name, then the car's order. */
  cars: (CatalogueCarRow & {
    trims: number;
    colours: number;
    interiors: number;
    /**
     * The lowest trim price in each market. A market can be here twice: its official price first, then
     * the lowest one that isn't official. Never show the second without saying so.
     */
    prices_from: { market_code: string; currency: string; amount: number; is_official: boolean }[];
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
  prices: CatalogueTrimPrice[];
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
  prices: CataloguePrice[];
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

/** One configurator of a car. It can serve more than one market. */
export interface CatalogueSide {
  brand_key: string;
  model_key: string;
  /** The configurator's own market in the current admin. */
  market_code: string | null;
  is_main: boolean;
  /** Every market it serves; empty when not known. Absent before 20261231200000_car_markets.sql. */
  markets?: string[];
  frames_url: string | null;
  /** Only when one car was asked for; null when this side has none. */
  settings?: {
    saved_at: string;
    /** Without its colours, interiors, trims, folders, fonts and icons. */
    document: Record<string, unknown>;
    /** Each trim's pictures in a full turn, in the trims' order. */
    turns: { trim: string | null; pictures: number | null }[];
    /** Null for a car without ambient light. */
    ambient: string | null;
  } | null;
}

export interface CatalogueSides {
  cars: {
    model_id: string;
    /** The markets whose showroom has the car; null when this database has no showroom. */
    showroom: string[] | null;
    /** The main side first. */
    sides: CatalogueSide[];
  }[];
}

export interface CatalogueReadFunctions {
  admin_catalogue_cars: { Args: Record<never, never>; Returns: CatalogueCars };
  admin_catalogue_car: { Args: { p_model_id: string }; Returns: CatalogueCar };
  /** Every car, or one with its settings. */
  admin_catalogue_sides: { Args: { p_model_id?: string }; Returns: CatalogueSides };
}
