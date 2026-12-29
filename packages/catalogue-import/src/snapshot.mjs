// @ts-check
// What the database holds now, as one JSON value. Read only. It never reads bookings, leads or a
// frame key: from ops.frame_keys it takes the brand and model names, to check every one has a car.

/** The optional tables, and what the snapshot asks of each. */
export const OPTIONAL_TABLES = /** @type {const} */ ([
  "catalog.models",
  "brochures.model_ids",
  "ops.frame_keys",
]);

export const PRESENT_SQL = `select pg_catalog.jsonb_object_agg(t, pg_catalog.to_regclass(t) is not null) from pg_catalog.unnest(array[${OPTIONAL_TABLES.map((t) => `'${t}'`).join(", ")}]) t`;

/** @param {string} name @param {string} columns @param {string} from @param {string} order */
const list = (name, columns, from, order) =>
  `'${name}', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x.*) order by ${order}), '[]'::jsonb) from (select ${columns} from ${from}) x)`;

/** @param {Record<string, boolean>} present @returns {string} a scalar jsonb expression */
export function snapshotExpression(present) {
  const parts = [
    list("brands", "id, slug, name, status, deleted_at", "public.brands", "x.id"),
    list("markets", "id, brand_id, market_code, currency", "public.brand_markets", "x.id"),
    list(
      "models",
      "id, brand_id, slug, name_en, name_ar, order_index, publish_state, sale_status, enhanced_url, asset_base_path, deleted_at",
      "public.models",
      "x.id",
    ),
    list(
      "trims",
      "id, brand_id, model_id, slug, name_en, name_ar, fuel, order_index, publish_state",
      "public.trims",
      "x.id",
    ),
    list(
      "trimPrices",
      "id, brand_id, trim_id, market_code, price_amount, on_request",
      "public.trim_prices",
      "x.id",
    ),
    list("vocabulary", "id, kind, display_en", "public.vocabulary_registry", "x.id"),
    list(
      "options",
      "id, brand_id, model_id, kind, vocabulary_id, display_en, display_ar, swatch_hex, swatch_hex_2, all_trims, trim_ids, order_index, selectable, unavailable_reason_en",
      "public.option_assignments",
      "x.id",
    ),
    list(
      "optionPrices",
      "id, brand_id, option_assignment_id, market_code, price_amount, on_request",
      "public.option_prices",
      "x.id",
    ),
    list(
      "configs",
      "distinct on (model_id) model_id, version, document",
      "public.configurator_configs order by model_id, version desc",
      "x.model_id",
    ),
    list(
      "legacyIds",
      "id, system, kind, legacy_key, brand_id, model_id, trim_id, vocabulary_id",
      "public.legacy_ids",
      "x.id",
    ),
  ];
  if (present["catalog.models"]) {
    parts.push(
      `'showroom', pg_catalog.jsonb_build_object(${[
        list(
          "models",
          "m.id, m.brand, m.name, m.status, s.enhanced_url, coalesce(s.coming_soon, false) as coming_soon",
          "catalog.models m left join catalog.settings s on s.model_id = m.id",
          "x.id",
        ),
        list("trims", "model_id, id, name, powertrain", "catalog.trims", "x.model_id, x.id"),
        list("options", "model_id, id, kind, name, swatch", "catalog.options", "x.model_id, x.id"),
        list(
          "rules",
          "model_id, trim_id, option_id, selectable, reason",
          "catalog.option_rules",
          "x.model_id, x.trim_id, x.option_id",
        ),
        list(
          "prices",
          "distinct on (market_code, model_id, trim_id, option_id) market_code, model_id, trim_id, option_id, amount",
          "catalog.prices where valid_from <= pg_catalog.now() order by market_code, model_id, trim_id, option_id, valid_from desc, id desc",
          "x.market_code, x.model_id, x.trim_id, x.option_id",
        ),
        list("markets", "code, currency", "catalog.markets", "x.code"),
      ].join(", ")})`,
      "'showroomStock', (select pg_catalog.count(*) from catalog.stock)",
    );
  }
  if (present["brochures.model_ids"]) {
    parts.push(
      list(
        "modelIds",
        "admin_model_id, brand_id, catalog_model_id, trim_of",
        "brochures.model_ids",
        "x.admin_model_id",
      ),
    );
  }
  if (present["ops.frame_keys"]) {
    parts.push(list("frameKeys", "distinct brand, model", "ops.frame_keys", "x.brand, x.model"));
  }
  return `pg_catalog.jsonb_build_object(${parts.join(",\n  ")})`;
}

/**
 * @typedef {{ id: string, slug: string, name: string, status: string, deleted_at: string | null }} DbBrand
 * @typedef {{ id: string, brand_id: string, market_code: string, currency: string }} DbMarket
 * @typedef {{ id: string, brand_id: string, slug: string, name_en: string, name_ar: string, order_index: number, publish_state: string, sale_status: string, enhanced_url: string | null, asset_base_path: string | null, deleted_at: string | null }} DbModel
 * @typedef {{ id: string, brand_id: string, model_id: string, slug: string, name_en: string, name_ar: string, fuel: string | null, order_index: number, publish_state: string }} DbTrim
 * @typedef {{ id: string, brand_id: string, trim_id: string, market_code: string, price_amount: number | null, on_request: boolean }} DbTrimPrice
 * @typedef {{ id: string, brand_id: string, model_id: string, kind: string, vocabulary_id: string, display_en: string | null, display_ar: string | null, swatch_hex: string | null, swatch_hex_2: string | null, all_trims: boolean, trim_ids: string[] | null, order_index: number, selectable: boolean, unavailable_reason_en: string | null }} DbOption
 * @typedef {{ id: string, brand_id: string, option_assignment_id: string, market_code: string, price_amount: number | null, on_request: boolean }} DbOptionPrice
 * @typedef {{ id: string, system: string, kind: string, legacy_key: string, brand_id: string, model_id: string | null, trim_id: string | null, vocabulary_id: string | null }} DbLegacyId
 * @typedef {{
 *   models: Array<{ id: string, brand: string, name: string, status: string, enhanced_url: string | null, coming_soon: boolean }>,
 *   trims: Array<{ model_id: string, id: string, name: string, powertrain: string | null }>,
 *   options: Array<{ model_id: string, id: string, kind: string, name: string, swatch: string | null }>,
 *   rules: Array<{ model_id: string, trim_id: string, option_id: string, selectable: boolean, reason: string | null }>,
 *   prices: Array<{ market_code: string, model_id: string, trim_id: string, option_id: string | null, amount: number }>,
 *   markets: Array<{ code: string, currency: string }>,
 * }} Showroom
 * @typedef {{
 *   brands: DbBrand[], markets: DbMarket[], models: DbModel[], trims: DbTrim[], trimPrices: DbTrimPrice[],
 *   vocabulary: Array<{ id: string, kind: string, display_en: string }>, options: DbOption[],
 *   optionPrices: DbOptionPrice[], configs: Array<{ model_id: string, version: number, document: unknown }>,
 *   legacyIds: DbLegacyId[], showroom?: Showroom, showroomStock?: number,
 *   modelIds?: Array<{ admin_model_id: string, brand_id: string, catalog_model_id: string, trim_of: { model: string, trim: string } | null }>,
 *   frameKeys?: Array<{ brand: string, model: string }>,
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
  legacyIds: [],
});
