// The fake's car and brand markets (A12, editing step 1): the two reads and the five writes of
// supabase/migrations/20261231220000_car_markets_writes.sql, on the made-up cars of catalogue.mjs, with its
// refusals in its own words. The writes are reached through admin-mutate's own handler (new-leads.mjs, serve).
// This is not the database: SQL test 0061 checks that.
import { LINKS, pricedMarkets } from "./catalogue.mjs";

const uuid = (kind, n) => `ca400000-0000-4000-8000-${kind}${String(n).padStart(10, "0")}`;
const BRAND_KEYS = [...new Set(LINKS.map((l) => l.brand_name.replace(" qy", "")))];
/** The brand's id in the database, by its name. */
export const brandId = (name) => uuid("b0", BRAND_KEYS.indexOf(name) + 1);
export const configuratorId = (i) => uuid("c0", i + 1);

const raise = (status, code, message) => ({ status, body: { code, message, details: null } });
const CHANGED = "somebody else changed this first: look at it again";

export function marketsFake({ state, access, canExecute }) {
  let cars, brands, stamp;
  const configurators = LINKS.map((l, i) => ({
    id: configuratorId(i),
    model_id: l.model_id,
    brand_key: l.brand_key,
    model_key: l.model_key,
    is_main: l.is_main,
    own_market: l.market_code,
  }));
  const brandOf = (model) =>
    brandId(LINKS.find((l) => l.model_id === model)?.brand_name.replace(" qy", ""));

  function reset() {
    stamp = 0;
    cars = new Map();
    for (const c of configurators) {
      const mine = cars.get(c.model_id) ?? new Map();
      if (c.own_market) mine.set(c.own_market, c.id);
      cars.set(c.model_id, mine);
    }
    brands = new Map(
      BRAND_KEYS.map((name) => [
        brandId(name),
        new Map(["QX", "QY", "QZ"].map((m) => [m, market(m, `${m}D`, `en-${m}`)])),
      ]),
    );
  }
  // As PostgREST writes a time, with microseconds: a page that parses it would send back another one.
  const market = (code, currency, locale) => ({
    market_code: code,
    currency,
    locale,
    live: false,
    updated_at: `2026-12-30T01:02:03.${String(100001 + stamp++)}+00:00`,
  });
  reset();

  const kept = (model, code) => [
    ...(configurators.some((c) => c.model_id === model && c.own_market === code)
      ? ["own_market"]
      : []),
    ...(pricedMarkets(model).includes(code) ? ["prices"] : []),
  ];
  const soldIn = (brand, code) =>
    [...cars].some(([model, mine]) => brandOf(model) === brand && mine.has(code));
  /** The database's rule for what may serve a market, or its refusal. */
  const check = (model, code, configurator) => {
    if (configurator && !configurators.some((c) => c.id === configurator && c.model_id === model))
      return raise(404, "PT404", "this car has no such configurator");
    const own = configurators.filter((c) => c.model_id === model && c.own_market === code);
    return own.length > 0 && !own.some((c) => c.id === configurator)
      ? raise(409, "PT409", "the current admin has a configurator for this market")
      : null;
  };

  const rpcs = {
    admin_car_markets: ({ p_model_id: model }) => {
      const mine = cars.get(model);
      if (!mine) return raise(404, "PT404", "no such car");
      const brand = brandOf(model);
      return {
        status: 200,
        body: {
          model_id: model,
          brand_id: brand,
          markets: [...mine].sort().map(([code, id]) => ({
            market_code: code,
            configurator_id: id,
            kept_by: kept(model, code),
          })),
          configurators: configurators
            .filter((c) => c.model_id === model)
            .map(({ model_id: _model, ...c }) => c),
          brand_markets: [...brands.get(brand).keys()].sort(),
        },
      };
    },
    admin_brand_markets: ({ p_brand_id: brand }) => {
      const mine = brands.get(brand);
      if (!mine) return raise(404, "PT404", "no such brand");
      const markets = [...mine.values()].sort((a, b) => a.market_code.localeCompare(b.market_code));
      return {
        status: 200,
        body: {
          brand_id: brand,
          markets: markets.map((m) => ({
            ...m,
            kept_by: soldIn(brand, m.market_code) ? ["cars"] : [],
          })),
        },
      };
    },
    admin_add_car_market: ({ p_model_id: model, p_market_code: code, p_configurator_id: id }) => {
      const mine = cars.get(model);
      if (!mine) return raise(404, "PT404", "no such car");
      if (!brands.get(brandOf(model)).has(code))
        return raise(409, "PT409", "the brand isn't sold in this market yet");
      if (mine.has(code)) return raise(409, "PT409", "the car is already in this market");
      const refused = check(model, code, id);
      if (refused) return refused;
      mine.set(code, id);
      return { status: 200, body: { model_id: model, market_code: code } };
    },
    admin_set_car_market_configurator: (a) => {
      const [model, code] = [a.p_model_id, a.p_market_code];
      const mine = cars.get(model);
      if (!mine?.has(code)) return raise(404, "PT404", "the car isn't in this market");
      if (mine.get(code) !== a.p_expected_configurator_id) return raise(409, "PT409", CHANGED);
      const refused = check(model, code, a.p_configurator_id);
      if (refused) return refused;
      mine.set(code, a.p_configurator_id);
      return { status: 200, body: { model_id: model, market_code: code } };
    },
    admin_remove_car_market: (a) => {
      const [model, code] = [a.p_model_id, a.p_market_code];
      const mine = cars.get(model);
      if (!mine?.has(code)) return raise(404, "PT404", "the car isn't in this market");
      if (mine.get(code) !== a.p_expected_configurator_id) return raise(409, "PT409", CHANGED);
      if (kept(model, code).length > 0) return raise(409, "PT409", "the car has prices there");
      mine.delete(code);
      return { status: 200, body: { model_id: model, market_code: code } };
    },
    admin_add_brand_market: (a) => {
      const mine = brands.get(a.p_brand_id);
      if (!mine) return raise(404, "PT404", "no such brand");
      if (mine.has(a.p_market_code))
        return raise(409, "PT409", "the brand is already in this market");
      mine.set(a.p_market_code, market(a.p_market_code, a.p_currency, a.p_locale));
      return { status: 200, body: mine.get(a.p_market_code) };
    },
    admin_remove_brand_market: (a) => {
      const [mine, code] = [brands.get(a.p_brand_id), a.p_market_code];
      if (!mine?.has(code)) return raise(404, "PT404", "the brand isn't in this market");
      if (mine.get(code).updated_at !== a.p_expected_updated_at)
        return raise(409, "PT409", CHANGED);
      if (soldIn(a.p_brand_id, code)) return raise(409, "PT409", "the brand still has cars there");
      mine.delete(code);
      return { status: 200, body: { market_code: code } };
    },
  };
  const READS = ["admin_car_markets", "admin_brand_markets"];

  return {
    reset,
    handles: (name) => Object.hasOwn(rpcs, name),
    /** Somebody else's change, behind the page's back. */
    change: (model, code, configurator) => void cars.get(model).set(code, configurator),
    rpc(name, claims, args) {
      if (state.markets === "missing") return raise(404, "PGRST202", "no such function");
      if (
        !canExecute(claims, `public.${name}`) ||
        !access(claims, READS.includes(name) ? "r" : "w")
      )
        return raise(403, "42501", "not allowed");
      if (state.markets === "down") return raise(500, "XX000", "down");
      return rpcs[name](args);
    },
  };
}
