// The fake's car prices (A12, editing): the read and the three writes of
// supabase/migrations/20261231490000_car_prices_writes.sql, on the made-up cars of catalogue.mjs, with its
// refusals in its own words. The writes are reached through admin-mutate's own handler (new-leads.mjs, serve).
// This is not the database: SQL test 0089 checks that.
import { carRecord, LINKS } from "./catalogue.mjs";

const raise = (status, code, message) => ({ status, body: { code, message, details: null } });
const CHANGED = "somebody else changed this first: look at it again";
const PRICE_ROLES = ["superadmin", "ops"];

export function pricesFake({ state, role, access, canExecute }) {
  let cars, stamp;
  const reset = () => {
    stamp = 0;
    cars = new Map();
  };
  reset();
  // As PostgREST writes a time, with microseconds: a page that parses it would send back another one.
  const rowId = () => `ca400000-0000-4000-8000-f${String(stamp++).padStart(11, "0")}`;
  const now = () => `2027-01-01T10:00:00.${String(100001 + stamp++)}+00:00`;

  /** A car as somebody first asks for it: its prices were all imported. */
  function car(id) {
    if (!cars.has(id)) {
      const c = carRecord(id);
      if (!c) return null;
      const history = [];
      const trims = c.trims.map((t) => ({
        id: t.id,
        name_en: t.name_en,
        prices: t.prices.map((p) => {
          const at = now();
          history.unshift({
            id: rowId(),
            ...p,
            trim_id: t.id,
            change: "insert",
            at,
            by: null,
          });
          return { ...p, updated_at: at };
        }),
      }));
      cars.set(id, { ...c, trims, history });
    }
    return cars.get(id);
  }
  const sold = (id) => LINKS.filter((l) => l.model_id === id).flatMap((l) => l.markets);
  const find = (trim) => {
    for (const { model_id: id } of LINKS) {
      const t = car(id)?.trims.find((x) => x.id === trim);
      if (t) return { car: car(id), trim: t };
    }
    return null;
  };
  const keep = (c, trim, price, change, by) => {
    const { updated_at: _at, ...was } = price;
    c.history.unshift({ id: rowId(), ...was, trim_id: trim, change, at: now(), by });
  };

  function set(a, by) {
    const found = find(a.p_trim_id);
    if (!found) return raise(404, "PT404", "no such trim");
    const { car: c, trim } = found;
    const i = trim.prices.findIndex((p) => p.market_code === a.p_market_code);
    if ((trim.prices[i]?.updated_at ?? null) !== a.p_expected_updated_at)
      return raise(409, "PT409", CHANGED);
    if (i < 0 && !sold(c.id).includes(a.p_market_code))
      return raise(
        409,
        "PT409",
        "the car isn't sold in this market: add the market to the car first",
      );
    const price = {
      market_code: a.p_market_code,
      amount: a.p_price_amount,
      on_request: a.p_on_request,
      is_official: a.p_is_official,
      source_url: a.p_source_url,
      seen_on: a.p_seen_on,
      updated_at: now(),
    };
    trim.prices.splice(i < 0 ? trim.prices.length : i, i < 0 ? 0 : 1, price);
    keep(c, trim.id, price, i < 0 ? "insert" : "update", by);
    return { status: 200, body: { trim_id: trim.id, market_code: a.p_market_code } };
  }

  const rpcs = {
    admin_car_prices: ({ p_model_id: id }, claims) => {
      const c = car(id);
      if (!c) return raise(404, "PT404", "no such car");
      const markets = [
        ...new Set([...sold(id), ...c.trims.flatMap((t) => t.prices.map((p) => p.market_code))]),
      ].sort();
      return {
        status: 200,
        body: {
          model_id: id,
          publish_state: c.publish_state,
          name_en: c.name_en,
          name_ar: c.name_ar,
          may_set_prices: PRICE_ROLES.includes(role(claims)),
          may_set_name: access(claims, "w"),
          markets: markets.map((m) => ({
            market_code: m,
            currency: `${m}D`,
            sold: sold(id).includes(m),
          })),
          trims: c.trims,
          history: c.history,
        },
      };
    },
    admin_set_trim_price: (a, claims) => set(a, `Fixture ${role(claims)}`),
    admin_remove_trim_price: (a, claims) => {
      const found = find(a.p_trim_id);
      const i = found?.trim.prices.findIndex((p) => p.market_code === a.p_market_code) ?? -1;
      if (i < 0) return raise(404, "PT404", "there is no price here");
      const { car: c, trim } = found;
      if (trim.prices[i].updated_at !== a.p_expected_updated_at)
        return raise(409, "PT409", CHANGED);
      const [gone] = trim.prices.splice(i, 1);
      keep(c, trim.id, gone, "delete", `Fixture ${role(claims)}`);
      return { status: 200, body: { trim_id: trim.id, market_code: a.p_market_code } };
    },
    admin_set_car_arabic_name: (a) => {
      const c = car(a.p_model_id);
      if (!c) return raise(404, "PT404", "no such car");
      if (c.name_ar !== a.p_expected_name_ar) return raise(409, "PT409", CHANGED);
      c.name_ar = a.p_name_ar ?? c.name_en;
      return { status: 200, body: { model_id: c.id, name_ar: c.name_ar } };
    },
  };

  return {
    reset,
    handles: (name) => Object.hasOwn(rpcs, name),
    /** Somebody else's price, behind the page's back. */
    change: (trim, market, amount) => {
      const at = find(trim)?.trim.prices.find((p) => p.market_code === market)?.updated_at ?? null;
      set(
        {
          p_trim_id: trim,
          p_market_code: market,
          p_expected_updated_at: at,
          p_price_amount: amount,
          p_on_request: false,
          p_is_official: true,
          p_source_url: null,
          p_seen_on: "2026-12-31",
        },
        "Fixture superadmin",
      );
    },
    rpc(name, claims, args) {
      if (state.carPrices === "missing") return raise(404, "PGRST202", "no such function");
      // Taken back: nobody may call them.
      if (state.carPrices === "refused") return raise(403, "42501", "permission denied");
      const needs = name === "admin_car_prices" ? "r" : "w";
      if (!canExecute(claims, `public.${name}`) || !access(claims, needs))
        return raise(403, "42501", "not allowed");
      if (name.endsWith("_trim_price") && !PRICE_ROLES.includes(role(claims)))
        return raise(403, "42501", "not allowed: only the owner and operations change prices");
      if (state.carPrices === "down") return raise(500, "XX000", "down");
      return rpcs[name](args, claims);
    },
  };
}
