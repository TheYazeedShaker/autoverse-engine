// The Cars pages' reads (A12: supabase/migrations/20261231100000_catalogue_reads.sql and
// 20261231130000_catalogue_sides.sql), as the
// contract fake answers them: the same shapes, order and refusals, made-up cars.
// catalogue.contract.test.ts parses every answer with the page's own schemas.

const id = (n) => `ca400000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const noStats = {
  seats: null,
  accel_0_100_s: null,
  power_hp: null,
  top_speed_kph: null,
  torque_nm: null,
};
const price = (market_code, amount, source = null) => ({
  market_code,
  amount,
  on_request: amount === null,
  is_official: source === null,
  source_url: source,
  seen_on: source && "2026-12-20",
});
const trim = (n, name_en, name_ar, more = {}) => ({
  id: id(n),
  name_en,
  name_ar,
  publish_state: "draft",
  fuel: null,
  drive: null,
  ...noStats,
  prices: [],
  ...more,
});
const option = (n, kind, name_en, name_ar, swatch_hex, more = {}) => ({
  id: id(n),
  kind,
  name_en,
  name_ar,
  swatch_hex,
  swatch_hex_2: null,
  all_trims: true,
  trim_ids: [],
  selectable: true,
  unavailable_reason_en: null,
  prices: [],
  ...more,
});

const car = (n, brand, order_index, name_en, more = {}) => ({
  id: id(n),
  slug: name_en.toLowerCase().replaceAll(" ", "-"),
  name_en,
  name_ar: name_en,
  brand_slug: brand.toLowerCase(),
  brand_name: brand,
  year: null,
  badge_label: null,
  body_type: null,
  fuel: null,
  order_index,
  publish_state: "draft",
  sale_status: "on_sale",
  in_configurator: true,
  ...noStats,
  fuel_category: null,
  drive: null,
  transmission: null,
  efficiency_label_en: null,
  efficiency_label_ar: null,
  efficiency_value: null,
  enhanced_url: null,
  asset_base_path: null,
  markets: [],
  trims: [],
  options: [],
  specs: [],
  pictures: [],
  settings: null,
  ...more,
});

const MARKETS = [
  { market_code: "QX", currency: "QXD" },
  { market_code: "QY", currency: "QYD" },
];

/** By brand, then order. */
const cars = () => [
  car(1, "Kestrane", 0, "K 9", {
    trims: [trim(11, "S", "S")],
    settings: { version: 1, saved_at: "2026-12-29T09:00:00Z", document: { model: "unreadable" } },
  }),
  car(2, "Lumora", 0, "Vela 3", {
    name_ar: "فيلا 3",
    year: 2026,
    badge_label: "Long range",
    body_type: "SUV",
    fuel: "Plug-in hybrid",
    fuel_category: "Plug-in hybrid",
    drive: "AWD",
    transmission: "Automatic",
    publish_state: "published",
    seats: 7,
    accel_0_100_s: 5.9,
    power_hp: 1210,
    top_speed_kph: 210,
    efficiency_label_en: "Electric range",
    efficiency_label_ar: "المدى الكهربائي",
    efficiency_value: "121 km",
    enhanced_url: "https://enhanced.example.test/vela",
    asset_base_path: "https://frames.example.test/lumora/Vela_3/",
    markets: MARKETS,
    trims: [
      trim(21, "Base", "أساسية", {
        publish_state: "published",
        prices: [price("QX", 129900), price("QY", 88000.5)],
      }),
      trim(22, "Top Line", "توب لاين", {
        fuel: "Electric",
        power_hp: 1300,
        prices: [price("QX", 145900), price("QY", null)],
      }),
    ],
    options: [
      option(31, "exterior_color", "Pearl White", "أبيض لؤلؤي", "#F0F0EE"),
      option(32, "exterior_color", "Dusk", "غسق", "#30364A", {
        swatch_hex_2: "#B08050",
        all_trims: false,
        trim_ids: [id(22)],
        prices: [price("QX", 5000)],
      }),
      option(33, "exterior_color", "Storm Grey", "رمادي", "#5A5F66", {
        selectable: false,
        unavailable_reason_en: "Arrives in May",
      }),
      option(34, "interior_color", "Black and Tan", "أسود وبني", null),
    ],
    specs: [
      {
        id: id(41),
        title_en: "Battery and charging",
        title_ar: "البطارية والشحن",
        groups: [
          {
            id: id(42),
            title_en: "Battery",
            title_ar: "البطارية",
            note_en: "Check before publishing.",
            rows: [
              {
                id: id(43),
                key_en: "Capacity",
                key_ar: "السعة",
                scope: "all_trims",
                value_en: "18.3 kWh",
                value_ar: "18.3 ك.و.س",
                trim_values: null,
              },
              {
                id: id(44),
                key_en: "Range",
                key_ar: "المدى",
                scope: "per_trim",
                value_en: null,
                value_ar: null,
                trim_values: {
                  [id(21)]: { en: "121 km", ar: "121 كم" },
                  [id(22)]: { en: "105 km", ar: "105 كم" },
                },
              },
            ],
          },
        ],
      },
    ],
    pictures: [
      {
        id: id(51),
        kind: "render",
        view_key: "side",
        width: 4096,
        height: 2160,
        trim_id: null,
        published: true,
      },
      {
        id: id(52),
        kind: "image",
        view_key: "interior-1",
        width: null,
        height: null,
        trim_id: id(22),
        published: false,
      },
    ],
    settings: {
      version: 2,
      saved_at: "2026-12-29T09:00:00Z",
      document: {
        model: { totalFrames: 92 },
        lightings: [{ id: "Outdoor", label: "Outdoor", icon: "sun" }, { broken: true }],
        dayNight: {
          day: { totalFrames: 122, framesPerSecond: 24 },
          night: { totalFrames: 120, framesPerSecond: 24 },
        },
        defaults: {
          gradeId: "top_line",
          colorId: "Pearl_White",
          interiorId: "Black_&_Tan",
          frameIndex: 12,
        },
        interactionBase: { exteriorColorId: "Pearl_White", folder: "Config-360" },
        ui: {
          showPrice: false,
          showBrandName: true,
          showModelName: true,
          reverseDrag: true,
          dragSensitivity: 3,
          modelNameSize: 40,
          iconMode: { modelName: true },
          fonts: { ui: { family: "Fixture Sans", weight: "600", tracking: ".1em" } },
        },
        interactions: [
          {
            id: "doors",
            label: "Doors",
            totalFrames: 81,
            framesPerSecond: 30,
            visibleRange: [2, 16],
            folder: "Config-Doors",
            startFrame: 9,
            positions: [
              { frame: 2, x: 43.8, y: 47.6 },
              { frame: 16, x: 23.3, y: 47.4 },
            ],
            reverse: false,
            returnToBaseOnComplete: true,
          },
        ],
      },
    },
  }),
  car(3, "Lumora", 1, "Orin Hybrid", { sale_status: "coming_soon", markets: MARKETS }),
  car(4, "Lumora", 2, "Orin Electric", {
    publish_state: "ready",
    in_configurator: false,
    markets: MARKETS,
    // Seen on a price list that isn't the maker's.
    trims: [
      trim(61, "One", "One", {
        prices: [price("QX", 91000, "https://www.prices.example.test/orin")],
      }),
    ],
  }),
];

const LIST_ONLY =
  "id slug name_en name_ar brand_slug brand_name year badge_label body_type fuel order_index publish_state sale_status in_configurator".split(
    " ",
  );

function listed(stored) {
  const prices_from = stored.markets.flatMap((m) => {
    return [true, false].flatMap((is_official) => {
      const amounts = stored.trims
        .flatMap((t) => t.prices)
        .filter((p) => p.market_code === m.market_code && p.is_official === is_official)
        .flatMap((p) => p.amount ?? []);
      return amounts.length ? [{ ...m, amount: Math.min(...amounts), is_official }] : [];
    });
  });
  const kinds = (kind) => stored.options.filter((o) => o.kind === kind).length;
  return {
    ...Object.fromEntries(LIST_ONLY.map((key) => [key, stored[key]])),
    trims: stored.trims.length,
    colours: kinds("exterior_color"),
    interiors: kinds("interior_color"),
    prices_from,
  };
}

const refusal = (status, code, message) => ({
  status,
  body: { code, message, details: null, hint: null },
});

/** Where each car is in today's configurator. Vela 3 is sold in two markets, under two brands there. */
export const LINKS = [
  [1, "QX", "Kestrane", "K 9"],
  [2, "QX", "Lumora", "Vela 3"],
  [2, "QY", "Lumora qy", "Vela_3"],
  [3, null, "Lumora", "Orin Hybrid"],
].map(([n, market_code, brand_name, model_name]) => ({
  model_id: id(n),
  market_code,
  markets: market_code === null ? [] : [market_code],
  is_main: brand_name !== "Lumora qy",
  brand_key: brand_name.toLowerCase().replace(" ", "-"),
  model_key: `car-${n}`,
  brand_name,
  model_name,
}));

/** The settings document behind one of the configurator's cars; null for a car without any. */
export const settingsDocumentOf = (link) =>
  cars().find((c) => c.id === link.model_id)?.settings?.document ?? null;

/** The colour and trim a car turns in behind its interaction buttons, by the configurator's two ids. */
export function turnBaseOf(brand, model) {
  const link = LINKS.find((l) => l.brand_key === brand && l.model_key === model);
  const base = cars().find((c) => c.id === link?.model_id)?.settings?.document.interactionBase;
  return { colour: base?.exteriorColorId ?? null, trim: base?.gradeId ?? null };
}

/** One car, a new copy each time: what prices.mjs starts from. */
export const carRecord = (model) => cars().find((c) => c.id === model) ?? null;

/** The markets a car has a price in, for what keeps them (markets.mjs). */
export const pricedMarkets = (model) => [
  ...new Set(
    (cars().find((c) => c.id === model)?.trims ?? []).flatMap((t) =>
      t.prices.map((p) => p.market_code),
    ),
  ),
];

/** "shared": K 9's one configurator serves both markets; Vela 3 still has one for each. */
const linksOf = (mode) =>
  mode === "shared"
    ? LINKS.map((l) => (l.model_id === id(1) ? { ...l, markets: ["QX", "QY"] } : l))
    : LINKS;
const carsOf = (mode) => {
  const all = cars();
  if (mode !== "shared") return all;
  const { settings } = all.find((c) => c.id === id(2));
  return all.map((c) => (c.id === id(1) ? { ...c, markets: MARKETS, settings } : c));
};

/** Each side with its own settings: Vela 3's in QY turn, open and move differently. */
function sidesOf(stored, whole, links) {
  const settings = (l) => {
    if (!stored.settings) return null;
    const { saved_at, document } = stored.settings;
    const turns = stored.trims.map((t) => ({ trim: t.name_en, pictures: 92 }));
    if (l.is_main) return { saved_at, document, turns, ambient: "frames" };
    const [doors] = document.interactions;
    return {
      saved_at,
      document: {
        ...document,
        ui: { ...document.ui, showPrice: true, dragSensitivity: 9 },
        interactions: [{ ...doors, startFrame: 11 }],
      },
      turns,
      ambient: "spherical",
    };
  };
  return links
    .filter((l) => l.model_id === stored.id)
    .map((l) => ({
      brand_key: l.brand_key,
      model_key: l.model_key,
      market_code: l.market_code,
      markets: l.markets,
      is_main: l.is_main,
      frames_url: `https://frames.example.test/${l.brand_key}/${l.model_key}/`,
      ...(whole ? { settings: settings(l) } : {}),
    }));
}
/** The showroom has Vela 3 in one market; nobody can say for K 9. */
const SHOWROOM = { [id(1)]: null, [id(2)]: ["QX"] };

/**
 * The cars the Overview's and the Analytics page's figures are about (fixtures.mjs, analytics.mjs), for
 * the tests that need the two to meet: two brands in one market, one in the other. gamma-10 isn't here,
 * as a car nobody has copied in yet.
 */
export const FIGURE_CARS = [
  ["fxa", "FXA QX", "QX", "alpha-01", "Alpha One"],
  ["fxa", "FXA QX", "QX", "alpha-02", "Alpha Two"],
  ["fixture-two", "Fixture Two", "QY", "beta", "Beta 9"],
  ...Array.from({ length: 9 }, (_, i) => [
    "fixture-two",
    "Fixture Two",
    "QY",
    `gamma-${i + 1}`,
    `Gamma ${i + 1}`,
  ]),
  ["fixture-one", "Fixture One", "QX", "m1", "M1"],
  ["fixture-one", "Fixture One", "QX", "m2", "M2"],
  ["fixture-two", "Fixture Two", "QY", "m3", "M3"],
].map(([brand_key, brand_name, market_code, model_key, model_name], i) => ({
  model_id: id(900 + i),
  market_code,
  markets: [market_code],
  is_main: true,
  brand_key,
  model_key,
  brand_name,
  model_name,
}));
export const FIGURE_CAR_ID = FIGURE_CARS[0].model_id;
const known = (brand_id, n, more) => ({ brand_id, model_id: `car-${n}`, ...more });
const use = { avg_seconds: 30, used_avg_seconds: 40, used_timed_sessions: 1, seen: null };
const places = { devices: {}, countries: {}, cities: {} };
const used = (brand, n, opens, visits, top_sites) =>
  known(brand, n, { opens, sessions: opens, used: visits, top_sites, ...use, ...places });

/**
 * What other areas' reads say of these cars, by today's brand and car ids. Added to their own fixtures
 * only while the Cars pages are on, so those pages' tests keep their figures.
 */
export const CARS_ELSEWHERE = {
  admin_analytics_period_totals: [
    used("kestrane", 1, 300, 40, { "www.kestrane.example.test": 280, "direct / unknown": 20 }),
    used("lumora", 2, 5000, 900, {
      "lumora.example.test": 4000,
      "news.stranger.example.test": 600,
      "www.copycat.example.test": 92,
      "studio.example.test": 50,
      "direct / unknown": 250,
      other: 8,
    }),
    used("lumora-qy", 2, 60, 12, { "qy.lumora.example.test": 60 }),
  ],
  admin_ops_uptime: [
    known("kestrane", 1, { checks: 2016, ok: 2016, percent: 100 }),
    known("lumora", 2, { checks: 2000, ok: 1999, percent: 99.95 }),
    known("lumora-qy", 2, { checks: 1000, ok: 900, percent: 90 }),
  ],
  admin_ops_failing_streaks: [
    known("lumora-qy", 2, { fails: 1, since: "2026-12-29T09:00:00+00:00" }),
  ],
};
/** The old brand ids of the first fixture client, on top of its own. */
export const CLIENT_OF_CARS = ["kestrane"];

export const CATALOGUE_READS = [
  "admin_catalogue_cars",
  "admin_catalogue_car",
  "admin_catalogue_links",
  "admin_catalogue_sides",
];

/** One call's answer. `role`: the caller's staff role when it may read the area, else null. */
export function answerCatalogue(mode, name, args, role) {
  if (mode === "missing") return refusal(404, "PGRST202", "no such function");
  if (mode === "before-sides" && name === "admin_catalogue_sides")
    return refusal(404, "PGRST202", "no such function");
  if (!role) return refusal(403, "42501", "not allowed");
  if (mode === "down") return refusal(500, "XX000", "down");
  if (name === "admin_catalogue_sides") {
    const some = ["empty", "figures", "figures-shared"].includes(mode) ? [] : carsOf(mode);
    const asked = some.filter((c) => !args.p_model_id || c.id === args.p_model_id);
    return {
      status: 200,
      body: {
        cars: asked.map((c) => ({
          model_id: c.id,
          showroom: c.id in SHOWROOM ? SHOWROOM[c.id] : [],
          sides: sidesOf(c, Boolean(args.p_model_id), linksOf(mode)),
        })),
      },
    };
  }
  // "figures-shared": the first one's configurator serves both markets.
  if (["figures", "figures-shared"].includes(mode) && name !== "admin_catalogue_car") {
    const links =
      mode === "figures"
        ? FIGURE_CARS
        : FIGURE_CARS.map((c, i) => (i === 0 ? { ...c, markets: ["QX", "QY"] } : c));
    const cars = FIGURE_CARS.map((c, i) =>
      car(900 + i, c.brand_key, i, c.model_name, { brand_name: c.brand_name }),
    );
    return {
      status: 200,
      body: name === "admin_catalogue_links" ? links : { cars: cars.map(listed) },
    };
  }
  const all = mode === "empty" ? [] : carsOf(mode);
  if (name === "admin_catalogue_links") {
    const links = linksOf(mode).filter((l) => !args.p_model_id || l.model_id === args.p_model_id);
    return { status: 200, body: mode === "empty" ? [] : links };
  }
  if (name === "admin_catalogue_cars") {
    return { status: 200, body: { cars: all.map(listed) } };
  }
  const one = all.find((c) => c.id === args.p_model_id);
  return one ? { status: 200, body: one } : refusal(404, "PT404", "no such car");
}
