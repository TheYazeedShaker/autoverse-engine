// @ts-check
// What the database holds now, as public.catalogue_import_snapshot returns it
// (supabase/migrations/20261231110000_catalogue_import.sql).

/**
 * @typedef {{ id: string, slug: string, name: string, status: string, deleted_at: string | null }} DbBrand
 * @typedef {{ id: string, brand_id: string, market_code: string, currency: string }} DbMarket
 * @typedef {{ id: string, brand_id: string, slug: string, name_en: string, name_ar: string, order_index: number, publish_state: string, sale_status: string, enhanced_url: string | null, asset_base_path: string | null, deleted_at: string | null }} DbModel
 * @typedef {{ id: string, brand_id: string, model_id: string, slug: string, name_en: string, name_ar: string, fuel: string | null, order_index: number, publish_state: string }} DbTrim
 * @typedef {{ id: string, brand_id: string, trim_id: string, market_code: string, price_amount: number | null, on_request: boolean, source_url?: string | null, set_by?: string | null }} DbTrimPrice
 * @typedef {{ id: string, brand_id: string, model_id: string, kind: string, vocabulary_id: string, display_en: string | null, display_ar: string | null, swatch_hex: string | null, swatch_hex_2: string | null, all_trims: boolean, trim_ids: string[] | null, order_index: number, selectable: boolean, unavailable_reason_en: string | null }} DbOption
 * @typedef {{ id: string, brand_id: string, option_assignment_id: string, market_code: string, price_amount: number | null, on_request: boolean }} DbOptionPrice
 * @typedef {{ id: string, system: string, kind: string, legacy_key: string, brand_id: string, model_id: string | null, trim_id: string | null, vocabulary_id: string | null }} DbLegacyId
 * @typedef {{ id: string, brand_id: string, model_id: string, brand_key: string, model_key: string, market_code: string | null, is_main: boolean, brand_name: string, model_name: string, frames_url: string | null, document: unknown }} DbConfiguratorCar
 * The showroom's tables hold display data (prices, stock, "coming soon" and more, all in the snapshot);
 * only what identifies a car, a trim or a colour is named here, so nothing else can be used.
 * @typedef {{
 *   models: Array<{ id: string, brand: string, name: string }>,
 *   trims: Array<{ model_id: string, id: string, name: string }>,
 *   options: Array<{ model_id: string, id: string, kind: string, name: string }>,
 * }} Showroom
 * @typedef {{
 *   brands: DbBrand[], markets: DbMarket[], models: DbModel[], trims: DbTrim[], trimPrices: DbTrimPrice[],
 *   vocabulary: Array<{ id: string, kind: string, display_en: string }>, options: DbOption[],
 *   optionPrices: DbOptionPrice[], configs: Array<{ model_id: string, version: number, document: unknown }>,
 *   configuratorCars: DbConfiguratorCar[], legacyIds: DbLegacyId[], showroom?: Showroom,
 *   modelIds?: Array<{ admin_model_id: string, brand_id: string, catalog_model_id: string, trim_of: { model: string, trim: string } | null }>,
 *   frameKeys?: Array<{ brand: string, model: string }>,
 *   removedTrimPrices?: Array<{ trim_id: string, market_code: string }>,
 * }} Snapshot
 */

/** @returns {Snapshot} */
export const emptySnapshot = () => ({
  brands: [],
  markets: [],
  models: [],
  trims: [],
  trimPrices: [],
  vocabulary: [],
  options: [],
  optionPrices: [],
  configs: [],
  configuratorCars: [],
  legacyIds: [],
});
