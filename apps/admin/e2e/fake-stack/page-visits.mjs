// PostHog's query API as the admin's page visits use it: four named queries, answered with fixture rows in
// the shape HogQL gives (arrays, in the select's order). It doesn't run the SQL; it checks the key, the
// project and that a query was sent. Fixture brands only.

export const QUERY_KEY = "phx_fixture";
export const QUERY_PROJECT = "1";

const visits = (scope, now, before, model = null) => [
  [scope, "now", ...now, model],
  ...(before ? [[scope, "before", ...before, model]] : []),
];

const ROWS = {
  admin_page_visits: [
    ...visits("brochure", [340, 300, 120, 90, 60], [250, 220, 80, 60, 40]),
    ...visits(
      "brochure /brands/fxa-qx/alpha-01",
      [210, 190, 90, 70, 44],
      [200, 180, 70, 50, 30],
      "ALPHA 1",
    ),
    ...visits("brochure /brands/fxa-qx", [80, 75, 0, 5, 9], null),
    ...visits("brochure /brands/fixture-two/beta-9", [100, 96, 30, 20, 11], [50, 48, 10, 10, 10]),
    ...visits("brochure /brands/fxa-qx/<script>alert(1)</script>", [1, 1, 0, 0, 0], null),
    ...visits("showroom", [500, 410, 200, 40, 30], [500, 400, 190, 30, 20]),
    ...visits("showroom /", [450, 400, 0, 0, 12], [440, 390, 0, 0, 10]),
    ...visits("showroom /brochure/gamma-1", [60, 55, 20, 40, 18], [90, 80, 20, 30, 10]),
    ...visits("showroom /configurator", [180, 150, 180, 0, 0], [170, 140, 170, 0, 0]),
  ],
  admin_page_sections: [
    ["brochure", "hero", "now", 338],
    ["brochure", "gallery", "now", 170],
    ["brochure", "hero", "before", 249],
    ["showroom", "The Range", "now", 300],
  ],
  admin_page_buttons: [
    ["brochure", "test drive", "https://www.dealer.example/book?name=Fixture+Person", "now", 31],
    ["brochure", "test drive", "https://dealer.example/book?x=2", "now", 9],
    ["brochure", "test drive", "https://dealer.example/book", "before", 20],
    ["brochure", "phone", "tel:+000000000041", "now", 14],
    ["showroom", "whatsapp", "https://wa.me/000000000041", "now", 6],
    ["showroom", "register interest", "", "now", 5],
  ],
  admin_page_audience: [
    ["device Mobile", 610],
    ["device Desktop", 200],
    ["country QA", 500],
    ["country ", 30],
    ["country EG", 280],
  ],
};

/** The status, body and headers for one query. */
export function answerQuery(mode, { path, authorization, body }) {
  if (path !== `/api/projects/${QUERY_PROJECT}/query/`) return { status: 404, body: {} };
  if (authorization !== `Bearer ${QUERY_KEY}`) return { status: 401, body: { detail: "no" } };
  if (mode === "down") return { status: 500, body: { detail: "down" } };
  if (body.query?.kind !== "HogQLQuery" || !body.query.query || !Object.hasOwn(ROWS, body.name))
    return { status: 400, body: { detail: "bad query" } };
  return { status: 200, body: { results: mode === "empty" ? [] : ROWS[body.name] } };
}
