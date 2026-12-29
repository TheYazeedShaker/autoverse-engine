// The Cars pages' two reads (A12: supabase/migrations/20261231100000_catalogue_reads.sql), as the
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
const price = (market_code, amount) => ({ market_code, amount, on_request: amount === null });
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
        dayNight: { day: {}, night: {} },
        defaults: {
          gradeId: "top_line",
          colorId: "Pearl_White",
          interiorId: "Black_&_Tan",
          frameIndex: 12,
        },
        ui: { showPrice: false, showBrandName: true, showModelName: true, dragSensitivity: 3 },
        interactions: [
          {
            id: "doors",
            label: "Doors",
            totalFrames: 81,
            framesPerSecond: 30,
            visibleRange: [2, 16],
          },
        ],
      },
    },
  }),
  car(3, "Lumora", 1, "Orin Hybrid", { sale_status: "coming_soon", markets: MARKETS }),
  car(4, "Lumora", 2, "Orin Electric", { publish_state: "ready", in_configurator: false }),
];

const LIST_ONLY =
  "id slug name_en name_ar brand_slug brand_name year badge_label body_type fuel order_index publish_state sale_status in_configurator".split(
    " ",
  );

function listed(stored) {
  const prices_from = stored.markets.flatMap((m) => {
    const amounts = stored.trims
      .flatMap((t) => t.prices)
      .filter((p) => p.market_code === m.market_code && p.amount !== null)
      .map((p) => p.amount);
    return amounts.length ? [{ ...m, amount: Math.min(...amounts) }] : [];
  });
  return {
    ...Object.fromEntries(LIST_ONLY.map((key) => [key, stored[key]])),
    trims: stored.trims.length,
    prices_from,
  };
}

const refusal = (status, code, message) => ({
  status,
  body: { code, message, details: null, hint: null },
});

/** Where each car is in today's configurator. Vela 3 is sold in two markets, under two brands there. */
const LINKS = [
  [1, "QX", "Kestrane", "K 9"],
  [2, "QX", "Lumora", "Vela 3"],
  [2, "QY", "Lumora qy", "Vela_3"],
  [3, null, "Lumora", "Orin Hybrid"],
].map(([n, market_code, brand_name, model_name]) => ({
  model_id: id(n),
  market_code,
  is_main: brand_name !== "Lumora qy",
  brand_key: brand_name.toLowerCase().replace(" ", "-"),
  model_key: `car-${n}`,
  brand_name,
  model_name,
}));

const REPORT = {
  counts: {
    brands: { found: 12, added: 11, changed: 0, same: 1 },
    models: { found: 39, added: 37, changed: 0, same: 2 },
    "trim prices": { found: 39, added: 38, changed: 0, same: 0 },
  },
  needsOwner: ["lumora/orin-hybrid: no Arabic name in today's data; the English one stands in"],
  disagreements: [
    `lumora/vela-3 and lumora-qy/vela-3, name: "Vela 3", "Vela_3". lumora/vela-3's is used, lumora-qy/vela-3's kept beside it`,
  ],
  unmapped: [],
  changes: [],
  kept: [],
  notes: ["2 markets are added, not live."],
};

/** The one-button import (20261231110000_catalogue_import.sql): owners only, one check at a time. */
export function importFake() {
  let check = null;
  const at = "2026-12-30T10:00:00Z";
  const plan_name = "0123456789ab";
  const rpcs = {
    admin_catalogue_import: () => ({ status: 200, body: check }),
    admin_catalogue_import_check: () => {
      if (check?.status === "checking")
        return refusal(409, "PT409", "a check is already under way");
      check = { ...blank, id: id(900 + (check ? 1 : 0)) };
      return { status: 200, body: { id: check.id, status: "checking" } };
    },
    admin_catalogue_import_approve: (args) => {
      if (args.p_id !== check?.id) return refusal(404, "PT404", "no such check");
      if (args.p_plan_name !== check.plan_name)
        return refusal(409, "PT409", "this is not the plan that was checked");
      if (check.stale)
        return refusal(409, "PT409", "the cars changed after this check: check again");
      Object.assign(check, {
        status: "imported",
        approved_at: at,
        approved_by: "Fixture superadmin",
        last_imported_at: at,
      });
      return { status: 200, body: { id: check.id, status: "imported" } };
    },
  };
  const blank = {
    status: "checking",
    reason: null,
    requested_at: at,
    requested_by: "Fixture superadmin",
    checked_at: null,
    source_commit: null,
    plan_name: null,
    report: null,
    approved_at: null,
    approved_by: null,
    last_imported_at: null,
  };
  return {
    reset: () => void (check = null),
    /** The job worker's answer to the open check: ready, empty, a failure's reason, or stale. */
    answer(kind) {
      if (!check) return;
      const done = { checked_at: at, source_commit: "a".repeat(40) };
      if (kind === "ready" || kind === "stale")
        Object.assign(check, done, {
          status: "ready",
          plan_name,
          report: REPORT,
          stale: kind === "stale",
        });
      else if (kind === "empty")
        Object.assign(check, done, { status: "empty", report: { ...REPORT, needsOwner: [] } });
      else Object.assign(check, { checked_at: at, status: "failed", reason: kind });
    },
    handles: (name) => Object.hasOwn(rpcs, name),
    rpc: (name, args, role) =>
      role === "superadmin"
        ? rpcs[name](args)
        : refusal(403, "42501", "not allowed: only an owner can do this"),
  };
}

export const CATALOGUE_READS = [
  "admin_catalogue_cars",
  "admin_catalogue_car",
  "admin_catalogue_links",
];

/** One call's answer. `role`: the caller's staff role when it may read the area, else null. */
export function answerCatalogue(mode, name, args, role) {
  if (mode === "missing") return refusal(404, "PGRST202", "no such function");
  if (!role) return refusal(403, "42501", "not allowed");
  if (mode === "down") return refusal(500, "XX000", "down");
  const all = mode === "empty" ? [] : cars();
  if (name === "admin_catalogue_links") {
    const links = LINKS.filter((l) => !args.p_model_id || l.model_id === args.p_model_id);
    return { status: 200, body: mode === "empty" ? [] : links };
  }
  if (name === "admin_catalogue_cars") {
    return { status: 200, body: { cars: all.map(listed) } };
  }
  const one = all.find((c) => c.id === args.p_model_id);
  return one ? { status: 200, body: one } : refusal(404, "PT404", "no such car");
}
