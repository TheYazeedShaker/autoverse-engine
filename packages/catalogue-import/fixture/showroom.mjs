// @ts-check
// A made-up showroom catalogue, whole, as public.catalogue_import_snapshot reads catalog.*. Everything
// but the ids and names is display data that the plan must not use.

/** @returns {import("../src/snapshot.mjs").Showroom} */
export const showroom = () => held();

const held = () => ({
  stock: 62,
  markets: [{ code: "ZZ", currency: "ZZD" }],
  models: [
    {
      id: "vela-three",
      brand: "lumora",
      name: "Vela Three",
      status: "on_sale",
      enhanced_url: "https://enhanced.example.com/vela",
      coming_soon: false,
    },
    {
      id: "orin",
      brand: "lumora",
      name: "Orin",
      status: "coming_soon",
      enhanced_url: null,
      coming_soon: true,
    },
    {
      id: "ghost",
      brand: "lumora",
      name: "Ghost",
      status: "hidden",
      enhanced_url: null,
      coming_soon: false,
    },
  ],
  trims: [
    { model_id: "vela-three", id: "base", name: "Base", powertrain: "PHEV" },
    { model_id: "vela-three", id: "luxe", name: "Luxe", powertrain: "PHEV" },
    { model_id: "vela-three", id: "sport", name: "Sport", powertrain: null },
    { model_id: "orin", id: "dm", name: "DM", powertrain: "PHEV" },
    { model_id: "orin", id: "ev", name: "EV", powertrain: "BEV" },
  ],
  options: [
    {
      model_id: "vela-three",
      id: "pearl-white",
      kind: "exterior_colour",
      name: "Pearl White",
      swatch: "#f0f0ee",
    },
    {
      model_id: "vela-three",
      id: "storm-gray",
      kind: "exterior_colour",
      name: "Storm Gray",
      swatch: "#5a5f60",
    },
    {
      model_id: "vela-three",
      id: "black-and-tan",
      kind: "interior",
      name: "Black and Tan",
      swatch: "#101010,#b08050",
    },
    { model_id: "vela-three", id: "winter", kind: "package", name: "Winter pack", swatch: null },
    {
      model_id: "orin",
      id: "pearl-white",
      kind: "exterior_colour",
      name: "Pearl White",
      swatch: null,
    },
  ],
  rules: [
    {
      model_id: "vela-three",
      trim_id: "base",
      option_id: "pearl-white",
      selectable: true,
      reason: null,
    },
    {
      model_id: "vela-three",
      trim_id: "luxe",
      option_id: "pearl-white",
      selectable: true,
      reason: null,
    },
    {
      model_id: "vela-three",
      trim_id: "base",
      option_id: "storm-gray",
      selectable: false,
      reason: "Arrives in May",
    },
    {
      model_id: "vela-three",
      trim_id: "luxe",
      option_id: "storm-gray",
      selectable: false,
      reason: "Arrives in May",
    },
    {
      model_id: "vela-three",
      trim_id: "base",
      option_id: "black-and-tan",
      selectable: true,
      reason: null,
    },
  ],
  prices: [
    { market_code: "ZZ", model_id: "orin", trim_id: "dm", option_id: null, amount: 990000 },
    { market_code: "ZZ", model_id: "orin", trim_id: "ev", option_id: null, amount: 0 },
    {
      market_code: "ZZ",
      model_id: "vela-three",
      trim_id: "base",
      option_id: "black-and-tan",
      amount: 0,
    },
    {
      market_code: "ZZ",
      model_id: "vela-three",
      trim_id: "base",
      option_id: null,
      amount: 1200000,
    },
    {
      market_code: "ZZ",
      model_id: "vela-three",
      trim_id: "luxe",
      option_id: null,
      amount: 1500000,
    },
    {
      market_code: "ZZ",
      model_id: "vela-three",
      trim_id: "sport",
      option_id: null,
      amount: 1600000,
    },
    {
      market_code: "ZZ",
      model_id: "vela-three",
      trim_id: "base",
      option_id: "pearl-white",
      amount: 5000,
    },
    {
      market_code: "ZZ",
      model_id: "vela-three",
      trim_id: "luxe",
      option_id: "pearl-white",
      amount: 5000,
    },
  ],
});

/** brochures.model_ids: the showroom's Orin is two cars in the configurator. */
export const modelIds = () => [
  { admin_model_id: "vela-3", brand_id: "lumora", catalog_model_id: "vela-three", trim_of: null },
  {
    admin_model_id: "orin-hybrid",
    brand_id: "lumora",
    catalog_model_id: "orin",
    trim_of: { model: "orin", trim: "dm" },
  },
  {
    admin_model_id: "orin-electric",
    brand_id: "lumora",
    catalog_model_id: "orin",
    trim_of: { model: "orin", trim: "ev" },
  },
];
