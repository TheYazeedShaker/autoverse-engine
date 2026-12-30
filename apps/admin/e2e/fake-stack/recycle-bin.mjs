// The fake's recycle bin: admin_soft_delete, admin_restore and admin_recycle_bin of
// supabase/migrations/20261215120000_staff_write_pattern.sql on the made-up cars of catalogue.mjs, with its
// refusals in its own words, and the Catalogue's reads without what is in it. This is not the database: SQL
// test 0033 checks that.
import { LINKS } from "./catalogue.mjs";
import { brandId } from "./markets.mjs";

const raise = (status, code, message) => ({ status, body: { code, message, details: null } });
const brandOf = (name) => name.replace(" qy", "");
const AREAS = { brand: "clients", model: "catalogue" };
/** Vela 3 is published and its brand is live; the others can be deleted. */
const LIVE = {
  brand: brandId("Lumora"),
  model: LINKS.find((l) => l.model_name === "Vela 3").model_id,
};
const slugOf = (name) => name.toLowerCase().replaceAll(" ", "-");
const DAY_MS = 86_400_000;

export function recycleBinFake({ state, access, canExecute }) {
  const known = {
    model: new Map(
      LINKS.map((l) => [
        l.model_id,
        { label: l.model_name.replace("_", " "), brand: brandId(brandOf(l.brand_name)) },
      ]),
    ),
    brand: new Map(
      LINKS.map((l) => [
        brandId(brandOf(l.brand_name)),
        { label: brandOf(l.brand_name), brand: brandId(brandOf(l.brand_name)) },
      ]),
    ),
  };
  let bin;
  const reset = () => (bin = { model: new Map(), brand: new Map() });
  reset();
  const gone = (model) => bin.model.has(model) || bin.brand.has(known.model.get(model)?.brand);

  const rpcs = {
    admin_recycle_bin: (entity) => ({
      status: 200,
      body: [...bin[entity]]
        .map(([id, at]) => ({
          entity,
          id,
          brand_id: known[entity].get(id).brand,
          slug: slugOf(known[entity].get(id).label),
          label: known[entity].get(id).label,
          deleted_at: new Date(at).toISOString(),
          deleted_by: null,
          archived_at: null,
          purge_after: new Date(at + 30 * DAY_MS).toISOString(),
        }))
        .reverse(),
    }),
    admin_soft_delete: (entity, id) => {
      if (!known[entity].has(id)) return raise(404, "PT404", `no such ${entity}`);
      if (id === LIVE[entity])
        return raise(
          409,
          "PT409",
          entity === "brand"
            ? "this brand is live: pause it before deleting it"
            : "this model is published: unpublish it before deleting it",
        );
      if (!bin[entity].has(id)) bin[entity].set(id, Date.now());
      return { status: 200, body: { id } };
    },
    admin_restore: (entity, id) => {
      if (!known[entity].has(id)) return raise(404, "PT404", `no such ${entity}`);
      if (entity === "model" && bin.brand.has(known.model.get(id).brand))
        return raise(409, "PT409", "this model's brand is deleted: restore the brand first");
      bin[entity].delete(id);
      return { status: 200, body: { id } };
    },
  };
  return {
    reset,
    handles: (name) => Object.hasOwn(rpcs, name),
    rpc(name, claims, { p_entity: entity, p_id: id }) {
      const area = AREAS[entity];
      if (!area) return raise(400, "22023", "unknown entity: must be brand or model");
      const want = name === "admin_recycle_bin" ? "r" : "w";
      if (!canExecute(claims, `public.${name}`) || !access(claims, area, want))
        return raise(403, "42501", "not allowed");
      if (state.recycleBin === "down") return raise(500, "XX000", "down");
      return rpcs[name](entity, id);
    },
    /** A Catalogue answer without what was deleted. */
    without(name, args, answer) {
      if (answer.status !== 200) return answer;
      if (name === "admin_catalogue_car")
        return gone(args.p_model_id) ? raise(404, "PT404", "no such car") : answer;
      const { body } = answer;
      return Array.isArray(body)
        ? { ...answer, body: body.filter((r) => !gone(r.model_id)) }
        : {
            ...answer,
            body: { ...body, cars: body.cars.filter((c) => !gone(c.id ?? c.model_id)) },
          };
    },
  };
}
