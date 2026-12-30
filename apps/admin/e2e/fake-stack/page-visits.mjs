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

// "Our pages": all, each group and each page; a visit in two groups is one visit of all.
const total = (scope, now, before, model = null) => [
  [scope, "now", ...now.slice(0, 5), model, ...now.slice(5)],
  ...(before ? [[scope, "before", ...before.slice(0, 5), model, ...before.slice(5)]] : []),
];
const LAST = "2026-12-26 09:42:00.123";
const NEVER = "1970-01-01 00:00:00.000";
const ours = (n, seconds = 40) => [n, n - 5, 0, 0, 0, n + 20, n - 10, seconds, LAST];
const dayRows = (scope, n) =>
  ["19", "20", "21", "22", "23", "24", "25", "26"].map((d, i) => [scope, `2026-12-${d}`, n + i]);
const PAGES = {
  our_pages_totals: [
    ...total("all", ours(900, 61.5), ours(600)),
    ...total("profile", ours(88, 148.2), ours(71)),
    ...total("profile /profile", ours(88, 148.2), ours(71)),
    ...total("pitch", ours(41, 212), ours(50)),
    ...total("pitch intro", ours(30, 180), ours(31)),
    ...total("pitch investor", ours(12, 260), ours(20)),
    ...total("pitch <b>odd</b>", ours(11), null),
    ...total(
      "pricing",
      [0, 0, 0, 0, 0, 0, 0, null, NEVER],
      [38, 29, 0, 0, 0, 40, 30, 95, "2026-12-15 16:03:00.000"],
    ),
    ...total(
      "brochures",
      [340, 300, 120, 90, 60, 400, 300, 61, LAST],
      [250, 220, 80, 60, 40, 300, 200, 60, LAST],
    ),
    ...total(
      "brochures /brands/fxa-qx/alpha-01",
      [210, 190, 90, 70, 44, 230, 200, 70, LAST],
      [200, 180, 70, 50, 30, 210, 190, 60, LAST],
      "ALPHA 1",
    ),
    ...total(
      "brochures /brands/fixture-two/beta-9",
      [100, 96, 30, 20, 11, 120, 90, 50, LAST],
      [50, 48, 10, 10, 10, 60, 40, 50, LAST],
    ),
    ...total(
      "showroom",
      [500, 410, 200, 40, 30, 520, 400, 53, LAST],
      [500, 400, 190, 30, 20, 520, 400, 50, LAST],
    ),
    ...total(
      "showroom /",
      [450, 400, 0, 0, 12, 470, 380, 50, LAST],
      [440, 390, 0, 0, 10, 460, 370, 50, LAST],
    ),
  ],
  our_pages_days: [...dayRows("all", 100), ...dayRows("profile", 9), ...dayRows("pitch", 4)],
  our_pages_audience: ["all", "profile", "pitch", "brochures", "showroom"].flatMap((scope) => [
    [scope, "device Mobile", 30],
    [scope, "device Desktop", 58],
    [scope, "country AE", 60],
    [scope, "country ", 28],
    [scope, "language en-US", 40],
    [scope, "language en", 20],
    [scope, "language ar-AE", 28],
    [scope, "from $direct", 50],
    [scope, "from www.linkedin.com", 38],
    [scope, "campaign ", 79],
    [scope, "campaign december-intro", 9],
  ]),
  our_pages_sections: [
    ["profile", "Contact", 20, 29],
    ["profile", "Cover", 1, 88],
    ["brochures", "hero", 0, 338],
    ["brochures", "gallery", 0, 170],
  ],
  our_pages_buttons: [
    ["profile", "Download", "", "now", 12],
    ["profile", "Download", "", "before", 10],
    ["profile", "Email us", "mailto:someone@studio.example", "now", 5],
    ["brochures", "test drive", "https://dealer.example/book?name=Fixture+Person", "now", 40],
  ],
  our_pages_problems: [
    ["pitch", "investor", 9, 2],
    ["pitch", "<b>odd</b>", 1, 0],
  ],
  // "<brand as sent> <market as sent> <page type>": the showroom's front page says neither.
  our_pages_tags: [
    ["showroom", "  fxa_showcase", 450],
    ["brochures", "fxa-qx  ", 280],
    ["brochures", "fixture-two  ", 100],
    ["showroom", "fxa  ", 60],
    ["brochures", "  ", 2],
  ],
  our_pages_since: [
    ["profile", "2026-11-01"],
    ["pitch", "2026-11-01"],
    ["pricing", "2026-12-07"],
    ["brochures", "2026-12-09"],
    ["showroom", "2026-12-09"],
  ],
  our_pages_latest: [
    ["profile", "/profile", "2026-12-26 11:20:00.000", "AE", "Desktop", 1, 412.4, 20, 20],
    ["profile", "/profile", "2026-12-26 08:05:00.000", "", "Mobile", 0, 0, 8, 20],
    ["pitch", "intro", "2026-12-25 10:00:00.000", "EG", "Desktop", 1, 95, 0, 0],
  ],
};
/** One brand, market or car: the rows of its pages, with a total of their own. */
function partOf(name, sql) {
  const list = (what) =>
    [...(new RegExp(`AND ${what} IN \\((.*)\\)`).exec(sql)?.[1] ?? "").matchAll(/'([^']*)'/g)].map(
      (m) => m[1],
    );
  const [group, tags, pages] = [
    /AND grp = '([a-z]+)'/.exec(sql)[1],
    list("tag").map((t) => t.split(" ")[0]),
    list("page"),
  ];
  if (name === "our_pages_days") return dayRows(group, 20);
  const mine = PAGES[name].filter(([scope]) => scope.split(" ")[0] === group);
  if (name !== "our_pages_totals") return mine;
  const own = mine.filter(([scope]) => {
    const page = scope.slice(group.length + 1);
    return pages.length > 0
      ? pages.includes(page)
      : page !== "" && (group === "showroom" || tags.includes(page.split("/")[2]));
  });
  return [...own, ...own.map(([, ...rest]) => [group, ...rest])];
}
const ANSWERS = { ...ROWS, ...PAGES };

/** The status, body and headers for one query. */
export function answerQuery(mode, { path, authorization, body }) {
  if (path !== `/api/projects/${QUERY_PROJECT}/query/`) return { status: 404, body: {} };
  if (authorization !== `Bearer ${QUERY_KEY}`) return { status: 401, body: { detail: "no" } };
  if (mode === "down") return { status: 500, body: { detail: "down" } };
  if (body.query?.kind !== "HogQLQuery" || !body.query.query || !Object.hasOwn(ANSWERS, body.name))
    return { status: 400, body: { detail: "bad query" } };
  const sql = body.query.query;
  const rows = sql.includes(" AND tag IN (") ? partOf(body.name, sql) : ANSWERS[body.name];
  return { status: 200, body: { results: mode === "empty" ? [] : rows } };
}
