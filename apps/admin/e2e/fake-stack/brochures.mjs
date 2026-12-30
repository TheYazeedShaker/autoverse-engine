// The Brochures page's read (public.admin_brochures, 20261231160000_brochures_read.sql) and the brochure
// site's open list, as the contract fake answers them. The cars are catalogue.mjs's. Made-up brands only.

const id = (n) => `ca400000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const row = (model_id, market_code, brand_key, model_key, state, more = {}) => ({
  model_id,
  market_code,
  brand_key,
  model_key,
  state,
  published_at: null,
  changed_since: false,
  page_brand: null,
  page_model: model_key,
  design: null,
  missing: [],
  sections_without_headline: 0,
  photo_count: 0,
  figures_confirmed: 0,
  figures_waiting: 0,
  ...more,
});
const EVERYTHING = ["text", "photos", "figures", "design"];
const at = "2026-12-20T09:00:00+00:00";

const ROWS = [
  // Live from the brochure site's own files, with a new version started.
  row(id(1), "QX", "kestrane", "car-1", "in_progress", {
    missing: ["text", "figures"],
    sections_without_headline: 2,
    figures_waiting: 1,
  }),
  row(id(1), "QY", "kestrane", "car-1", "taken_down", { published_at: at, missing: ["design"] }),
  row(id(2), "QX", "lumora", "car-2", "published", {
    published_at: at,
    changed_since: true,
    page_brand: "fxa-qx",
    page_model: "alpha-01",
  }),
  // The other market's brochure, saved under the main brand.
  row(id(2), "QY", "lumora", "car-2", "in_progress", { missing: ["photos", "design"] }),
  row(id(3), null, "lumora", "car-3", "none", { missing: EVERYTHING }),
  row(id(4), null, null, null, "none", { missing: EVERYTHING }),
  // A brochure of no car in the Catalogue.
  row(null, "QX", "lumora", "stray-9", "published", {
    published_at: at,
    page_brand: "lumora-qx",
  }),
];

export const OPEN_LIST = {
  list: 1,
  brochures: [
    { brand: "kestrane-qx", model: "car-1", market: "QX", address: "/brands/kestrane-qx/car-1" },
    { brand: "solo-qy", model: "lone-1", market: "QY", address: "/brands/solo-qy/lone-1" },
  ],
};

const refusal = (status, code) => ({
  status,
  body: { code, message: "refused", details: null, hint: null },
});

export function answerBrochures(mode, args, allowed) {
  if (mode === "missing") return refusal(404, "PGRST202");
  if (!allowed) return refusal(403, "42501");
  if (mode === "down") return refusal(500, "XX000");
  // ready: the one with photos and a design to do has nothing missing that the database can see.
  const ready = (r) =>
    mode === "ready" && r.missing.length === 2 && r.market_code === "QY"
      ? { ...r, missing: [] }
      : r;
  const rows = mode === "empty" ? [] : ROWS.map(ready);
  return {
    status: 200,
    body: rows.filter((r) => !args.p_model_id || r.model_id === args.p_model_id),
  };
}
