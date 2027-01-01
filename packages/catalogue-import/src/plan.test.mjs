import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { modelIds, showroom } from "../fixture/showroom.mjs";
import { FIXTURE_ANSWERS, FIXTURE_DATA, FIXTURE_SQL, fixtureSql } from "./fixture-sql.mjs";
import { canonical, looseKey, stableId, toSlug } from "./ids.mjs";
import { checkCars, planName } from "./check.mjs";
import { readFolder } from "./folder.mjs";
import { planImport, readPrice, TABLES } from "./plan.mjs";
import { formatReport, isEmpty } from "./report.mjs";
import { emptySnapshot } from "./snapshot.mjs";
import { Answers, parseAnswers, parseFiles, SourceError } from "./sources.mjs";

const files = () => parseFiles(readFolder(FIXTURE_DATA));
const answers = () => parseAnswers(readFileSync(FIXTURE_ANSWERS, "utf8"));
const source = () => ({ ...emptySnapshot(), showroom: showroom(), modelIds: modelIds() });

/** The database after a plan was applied, as the next snapshot reads it. */
function after(plan, before = source()) {
  const names = {
    brands: "brands",
    brand_markets: "markets",
    models: "models",
    trims: "trims",
    vocabulary_registry: "vocabulary",
    option_assignments: "options",
    trim_prices: "trimPrices",
    option_prices: "optionPrices",
    configurator_configs: "configs",
    configurator_cars: "configuratorCars",
    legacy_ids: "legacyIds",
  };
  const next = structuredClone(before);
  for (const t of TABLES) {
    const key = names[t];
    const updated = new Map(plan.updates[t].map((r) => [r.id, r]));
    const added = plan.inserts[t];
    const replaced =
      t === "configurator_configs" ? new Set(added.map((r) => r.model_id)) : new Set();
    next[key] = [
      ...next[key]
        .filter((r) => !replaced.has(r.model_id))
        .map((r) => ({ ...r, ...updated.get(r.id) })),
      ...added,
    ];
  }
  return next;
}
const car = (list, slug) => list.find((m) => m.slug === slug);

describe("reading", () => {
  it.each([
    ["1,234,000", 1234000],
    ["99.50", 99.5],
    [1500, 1500],
    ["", null],
    [null, null],
    ["on demand", undefined],
    ["12,34", undefined],
    ["-5", undefined],
    ["0", undefined],
    ["1e9", undefined],
  ])("reads the price %j as %j", (text, amount) => expect(readPrice(text)).toBe(amount));

  it("turns today's ids into Engine slugs, and compares spellings loosely", () => {
    expect(toSlug("Black_&_Tan")).toBe("black-tan");
    expect(looseKey("Black_&_Gray")).toBe(looseKey("black-and-grey"));
    expect(canonical({ b: 1, a: [{ d: 1, c: 2 }] })).toBe('{"a":[{"c":2,"d":1}],"b":1}');
    expect(stableId("a", "b")).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(stableId("a", "b")).not.toBe(stableId("ab"));
  });

  it("refuses an answers file with a field it doesn't know", () => {
    expect(Answers.safeParse({ brands: { lumora: { market: "ZZ" } } }).success).toBe(false);
  });
});

describe("the first import", () => {
  const plan = planImport(files(), source(), answers());

  it("adds everything as a draft, and no market live", () => {
    expect(plan.inserts.brands.every((r) => r.status === "draft")).toBe(true);
    expect(
      [...plan.inserts.models, ...plan.inserts.trims].every((r) => r.publish_state === "draft"),
    ).toBe(true);
    expect(plan.inserts.brand_markets.map((m) => m.live)).toEqual([false, false]);
  });

  it("keeps today's exact keys in the crosswalk, one Engine id per car", () => {
    const vela = car(plan.inserts.models, "vela-3");
    const keys = plan.inserts.legacy_ids.filter((l) => l.model_id === vela.id);
    expect(keys.map((l) => `${l.system} ${l.kind} ${l.legacy_key}`)).toEqual(
      expect.arrayContaining([
        "nmesis model vela-3",
        "nmesis cdn_prefix lumora/Vela_3/",
        "nmesis colour Pearl_White",
        "nmesis trim top_line",
        "showcase model vela-three",
        "showcase trim luxe",
        "showcase interior black-and-tan",
      ]),
    );
  });

  it("scopes an option to the trims that offer it, and leaves out one that none does", () => {
    const vela = car(plan.inserts.models, "vela-3");
    const top = plan.inserts.trims.find((t) => t.slug === "top-line");
    const options = plan.inserts.option_assignments.filter((o) => o.model_id === vela.id);
    const by = (id) => options.find((o) => o.vocabulary_id === id);
    expect(by("ext-pearl-white")).toMatchObject({ all_trims: true, trim_ids: null });
    expect(by("ext-dusk")).toMatchObject({
      all_trims: false,
      trim_ids: [top.id],
      swatch_hex: "#30364A",
      swatch_hex_2: "#101010",
    });
    expect(by("ext-old-red")).toBeUndefined();
    // The same word as a colour and as an interior: two names in the registry.
    expect(by("ext-storm-grey").kind).toBe("exterior_color");
    expect(by("int-storm-grey").kind).toBe("interior_color");
  });

  it("takes nothing from the showroom but which of its ids is which of ours", () => {
    // The showroom's figures are display data. Without them, the plan is the same, word for word.
    const bare = showroom();
    const ids = {
      models: bare.models.map(({ id, brand, name }) => ({ id, brand, name })),
      trims: bare.trims.map(({ model_id, id, name }) => ({ model_id, id, name })),
      options: bare.options.map(({ model_id, id, kind, name }) => ({ model_id, id, kind, name })),
    };
    expect(planImport(files(), { ...source(), showroom: ids }, answers())).toEqual(plan);
    // Without the showroom at all, only its ids are missing.
    const without = planImport(files(), { ...source(), showroom: undefined }, answers());
    const ours = (p) => ({
      ...p.inserts,
      legacy_ids: p.inserts.legacy_ids.filter((l) => l.system !== "showcase"),
    });
    expect(ours(without)).toEqual(ours(plan));
    expect(plan.inserts.legacy_ids.some((l) => l.system === "showcase")).toBe(true);
    expect(plan.inserts.option_prices).toEqual([]);
    expect(car(plan.inserts.models, "orin-hybrid").sale_status).toBe("on_sale");
    expect(formatReport(plan.report)).not.toMatch(/\b(990000|1500000|5000)\b|May|demo|price is 0/);
  });

  it("writes no price with no market", () => {
    const none = planImport(files(), source(), parseAnswers(undefined));
    expect(none.inserts.trim_prices).toEqual([]);
    expect(none.inserts.option_prices).toEqual([]);
    expect(none.inserts.brand_markets).toEqual([]);
    expect(none.report.needsOwner.join("\n")).toMatch(/lumora: 2 prices have no market/);
  });

  it("says what it could not place", () => {
    const text = formatReport(
      planImport(
        files(),
        { ...source(), frameKeys: [{ brand: "lumora", model: "gone" }] },
        answers(),
      ).report,
    );
    for (const line of [
      /kestrane\/k-1: its config file/,
      /k-0\.json: a config file for a car/,
      /trim sport \("Sport"\)/,
      /package winter/,
      /one car in the showroom and orin-hybrid \+ orin-electric/,
      /lumora\/ghost: no such car/,
      /frame key lumora\/gone/,
      /1 allowed and 1 blocked websites/,
      /price "on demand" can't be read/,
    ])
      expect(text).toMatch(line);
    // Who added a website stays out of it.
    expect(text).not.toContain("someone");
  });
});

describe("running it again", () => {
  const first = planImport(files(), source(), answers());

  it("does nothing when nothing changed", () => {
    const again = planImport(files(), after(first), answers());
    expect(again.report.changes).toEqual([]);
    expect(isEmpty(again)).toBe(true);
    expect(formatReport(again.report)).not.toMatch(/Needs an answer.*new/);
  });

  it("carries a change over, keeps ids, and adds a new version of the settings", () => {
    const changed = files();
    const vela = changed.brands[0].models[0];
    vela.car.grades[0].price = "1,250,000";
    vela.car.colors[0].hex = "#FFFFFF";
    const plan = planImport(changed, after(first), answers());
    expect(plan.updates.trim_prices.map((p) => p.price_amount)).toEqual([1250000]);
    expect(plan.updates.option_assignments).toHaveLength(1);
    expect(plan.inserts.configurator_configs.map((c) => c.version)).toEqual([2]);
    expect(plan.inserts.models).toEqual([]);
    expect(plan.inserts.legacy_ids).toEqual([]);
  });

  it("keeps what has gone from the source, and says so", () => {
    const fewer = files();
    fewer.brands[1].models = [];
    const plan = planImport(fewer, after(first), answers());
    expect(isEmpty(plan)).toBe(true);
    expect(plan.report.kept.join("\n")).toMatch(/model key k-9: in the Engine, no longer/);
  });

  it("keeps an Arabic name written in the Engine", () => {
    const db = after(first);
    car(db.models, "k-9").name_ar = "كي 9";
    expect(isEmpty(planImport(files(), db, answers()))).toBe(true);
    // Nor by the answers, when they say another, or when somebody has taken theirs off.
    const vela = car(db.models, "vela-3");
    for (const name of ["فيلا ثلاثة", vela.name_en]) {
      vela.name_ar = name;
      expect(isEmpty(planImport(files(), db, answers()))).toBe(true);
    }
  });

  it("never changes a price somebody set here, nor puts back one somebody removed", () => {
    const db = after(first);
    const [set, removed] = db.trimPrices;
    Object.assign(set, { set_by: "a-person", price_amount: 777 });
    db.trimPrices = db.trimPrices.filter((p) => p !== removed);
    db.removedTrimPrices = [{ trim_id: removed.trim_id, market_code: removed.market_code }];
    const plan = planImport(files(), db, answers());
    expect(isEmpty(plan)).toBe(true);
    expect(plan.report.kept.join("\n")).toMatch(/its price was set in the Engine/);
    expect(plan.report.kept.join("\n")).toMatch(/somebody removed its price/);
  });

  it("never changes or drops a price, or a fact, that came from somewhere else", () => {
    const db = after(first);
    const vela = car(db.models, "vela-3");
    Object.assign(vela, { sale_status: "coming_soon", enhanced_url: "https://e.example.com/v" });
    const [price] = db.trimPrices;
    Object.assign(price, { id: "typed-in-the-engine", price_amount: 777 });
    const plan = planImport(files(), db, answers());
    expect(isEmpty(plan)).toBe(true);
    expect(plan.report.kept.join("\n")).toMatch(/its price was set in the Engine/);
    // Its own price, once somebody has said where a figure for it came from.
    const own = after(first);
    Object.assign(own.trimPrices[0], { source_url: "https://p.example.com", price_amount: 777 });
    expect(isEmpty(planImport(files(), own, answers()))).toBe(true);
  });

  it.each([
    ["published", { publish_state: "published" }],
    ["deleted", { deleted_at: "2026-01-01T00:00:00Z" }],
  ])("changes nothing on a car that is %s", (_, state) => {
    const db = after(first);
    Object.assign(car(db.models, "vela-3"), state);
    const changed = files();
    changed.brands[0].models[0].name = "Vela Three";
    changed.brands[0].models[0].car.colors[0].hex = "#FFFFFF";
    const plan = planImport(changed, db, answers());
    // Only its row of today's configurator follows: the live address is made from that name.
    expect(plan.updates.configurator_cars.map((c) => c.model_name)).toEqual(["Vela Three"]);
    expect(
      isEmpty({ inserts: plan.inserts, updates: { ...plan.updates, configurator_cars: [] } }),
    ).toBe(true);
    expect(plan.report.kept.join("\n")).toMatch(/lumora\/vela-3: the car is/);
  });

  it("links a car made in the Engine without changing it", () => {
    const db = source();
    db.brands = [{ id: "b", slug: "lumora", name: "LUMORA", status: "live", deleted_at: null }];
    db.models = [
      {
        id: "m",
        brand_id: "b",
        slug: "vela-3",
        name_en: "Vela",
        name_ar: "ف",
        order_index: 9,
        publish_state: "draft",
        sale_status: "on_sale",
        enhanced_url: null,
        asset_base_path: null,
        deleted_at: null,
      },
    ];
    const plan = planImport(files(), db, answers());
    expect(plan.updates.brands).toEqual([]);
    expect(plan.updates.models).toEqual([]);
    expect(plan.inserts.option_assignments.some((o) => o.model_id === "m")).toBe(false);
    expect(plan.inserts.legacy_ids).toContainEqual(
      expect.objectContaining({ kind: "model", legacy_key: "vela-3", model_id: "m" }),
    );
    expect(car(plan.inserts.models, "orin-hybrid").brand_id).toBe("b");
  });
});

describe("the configurator's hidden prices, and zeros", () => {
  const hybrid = (plan) => {
    const id = car(plan.inserts.models, "orin-hybrid").id;
    const trims = plan.inserts.trims.filter((t) => t.model_id === id).map((t) => t.id);
    return plan.inserts.trim_prices.filter((p) => trims.includes(p.trim_id));
  };
  const said = (plan) =>
    Object.values(plan.report)
      .flat()
      .filter((l) => typeof l === "string")
      .join("\n");

  it("leaves a hidden price out, and says how many once for the brand", () => {
    const db = { ...source(), showroom: undefined };
    const plan = planImport(files(), db, answers());
    expect(hybrid(plan)).toEqual([]);
    expect(said(plan).match(/hidden in the configurator/g)).toHaveLength(1);
    expect(plan.report.notes).toContain(
      "lumora: 1 price is hidden in the configurator, so it was not brought in",
    );
    expect(said(plan)).not.toContain("2000000");
  });

  it.each([[true], [null], [undefined]])("brings a price in when showPrice is %s", (showPrice) => {
    const shown = files();
    shown.brands[0].models[1].car.ui = { showPrice };
    const plan = planImport(shown, { ...source(), showroom: undefined }, answers());
    expect(hybrid(plan).map((p) => p.price_amount)).toEqual([2000000]);
    expect(plan.report.notes).toContain("lumora: 3 trim prices in ZZ");
  });

  it("never asks for a market for prices nobody sees", () => {
    const plan = planImport(files(), source(), parseAnswers(undefined));
    expect(plan.report.needsOwner.join("\n")).toMatch(/lumora: 2 prices have no market/);
  });

  it("never brings in a 0", () => {
    const zero = files();
    zero.brands[0].models[0].car.grades[0].price = "0";
    const plan = planImport(zero, source(), answers());
    expect(plan.inserts.trim_prices.every((p) => p.price_amount > 0)).toBe(true);
    expect(plan.report.unmapped.join("\n")).toMatch(/the price "0" can't be read/);
  });
});

describe("one brand in two markets", () => {
  const plan = planImport(files(), source(), answers());
  const lumora = plan.inserts.brands.find((b) => b.slug === "lumora");
  const vela = car(plan.inserts.models, "vela-3");
  const side = (key) =>
    plan.inserts.configurator_cars.find((c) => c.brand_key === key && c.model_key === "vela-3");

  it("is one brand, and both of today's keys find it", () => {
    expect(plan.inserts.brands.map((b) => b.slug).sort()).toEqual(["kestrane", "lumora"]);
    const keys = plan.inserts.legacy_ids.filter(
      (l) => l.kind === "brand" && l.brand_id === lumora.id,
    );
    expect(keys.map((l) => l.legacy_key).sort()).toEqual(["lumora", "lumora-zy"]);
  });

  it("is one car where both sell it, with a price in each market and both frames folders", () => {
    expect(plan.inserts.models.filter((m) => m.slug === "vela-3")).toHaveLength(1);
    const base = plan.inserts.trims.find((t) => t.model_id === vela.id && t.slug === "base");
    const prices = plan.inserts.trim_prices.filter((p) => p.trim_id === base.id);
    expect(prices.map((p) => `${p.market_code} ${p.price_amount}`)).toEqual([
      "ZZ 1200000",
      "ZY 95000",
    ]);
    const folders = plan.inserts.legacy_ids.filter(
      (l) => l.kind === "cdn_prefix" && l.model_id === vela.id,
    );
    expect(folders.map((l) => l.legacy_key)).toEqual(["lumora/Vela_3/", "lumorazy/Vela_3/"]);
  });

  it("keeps each side's own names, and the second side's whole settings", () => {
    expect(side("lumora")).toMatchObject({
      is_main: true,
      market_code: "ZZ",
      brand_name: "Lumora",
      model_name: "Vela 3",
      document: null,
    });
    expect(side("lumora-zy")).toMatchObject({
      model_id: vela.id,
      is_main: false,
      market_code: "ZY",
      brand_name: "Lumora zy",
      model_name: "Vela_3",
    });
    expect(side("lumora-zy").document.colors.map((c) => c.id)).toContain("Sand");
  });

  it("lists every difference, and uses none of the second side's", () => {
    const text = plan.report.disagreements.join("\n");
    for (const line of [
      /name: "Vela 3", "Vela_3"/,
      /colour Storm_Grey, swatch: #5a5f66, #111111/,
      /colour Storm_Grey, offered on: base, top_line; base/,
      /colour Sand: only lumora-zy\/vela-3 has it/,
      /colour Dusk: only lumora\/vela-3 has it/,
      /settings that differ: lightings/,
    ])
      expect(text).toMatch(line);
    const options = plan.inserts.option_assignments.filter((o) => o.model_id === vela.id);
    expect(options.some((o) => o.vocabulary_id === "ext-sand")).toBe(false);
  });

  it("doesn't import one figure as two currencies", () => {
    expect(plan.report.needsOwner.join("\n")).toMatch(
      /lumora-zy\/vela-3, trim top_line: 1450000 .*looks copied/,
    );
  });

  it("says a second side's settings changed, without printing them", () => {
    const changed = files();
    changed.brands.find((b) => b.id === "lumora-zy").models[0].car.lightings = [];
    const again = planImport(changed, after(plan), answers());
    expect(again.report.changes).toEqual([
      "lumora-zy/vela-3, in the configurator: its settings changed",
    ]);
    expect(again.updates.configurator_cars).toHaveLength(1);
  });

  it("gives the brand a car only its second market has", () => {
    expect(car(plan.inserts.models, "vela-9")).toMatchObject({
      brand_id: lumora.id,
      order_index: 3,
    });
    expect(plan.inserts.configurator_cars.find((c) => c.model_key === "vela-9")).toMatchObject({
      is_main: true,
      brand_key: "lumora-zy",
      market_code: "ZY",
    });
  });

  it("doesn't join two cars that share an id but not a name", () => {
    const odd = files();
    odd.brands.find((b) => b.id === "lumora-zy").models[0].name = "Something else";
    const other = planImport(odd, source(), answers());
    expect(other.report.needsOwner.join("\n")).toMatch(/share an id but not a name/);
    expect(other.inserts.configurator_cars.some((c) => c.model_name === "Something else")).toBe(
      false,
    );
  });

  it.each([
    ["a brand that isn't there", { partOf: "nobody" }],
    ["itself", { partOf: "lumora-zy" }],
  ])("imports nothing of a brand made part of %s, and says so", (_, said) => {
    const a = answers();
    a.brands["lumora-zy"] = { markets: [], models: {}, ...said };
    const other = planImport(files(), source(), a);
    expect(other.report.needsOwner.join("\n")).toMatch(/lumora-zy: it can't be made part of/);
    expect(other.inserts.configurator_cars.some((c) => c.brand_key === "lumora-zy")).toBe(false);
  });

  it("doesn't swallow a brand the Engine already has as its own", () => {
    const alone = parseAnswers(JSON.stringify({ brands: {} }));
    const db = after(planImport(files(), source(), alone));
    const joined = planImport(files(), db, answers());
    expect(joined.report.needsOwner.join("\n")).toMatch(/already a brand of its own in the Engine/);
  });
});

describe("a check", () => {
  const check = (change = {}) =>
    checkCars({
      texts: readFolder(FIXTURE_DATA),
      answers: readFileSync(FIXTURE_ANSWERS, "utf8"),
      now: { hash: "h", snapshot: source() },
      ...change,
    });

  it("names the plan by what it writes", () => {
    const result = check();
    expect(result.plan_name).toMatch(/^[0-9a-f]{12}$/);
    expect(check().plan_name).toBe(result.plan_name);
    expect(planName({ ...result.plan, updates: {} })).not.toBe(result.plan_name);
    expect(result.snapshot_hash).toBe("h");
  });

  it("stores no plan when there is nothing to import", () => {
    const now = { hash: "h", snapshot: after(check().plan) };
    expect(Object.keys(check({ now }))).toEqual(["report"]);
  });

  it.each([
    ["no brands.json", { texts: new Map() }],
    ["a broken brands.json", { texts: new Map([["brands.json", "{"]]) }],
    [
      "a brand id that is no slug",
      { texts: new Map([["brands.json", '{"brands":[{"id":"A B","name":"x","models":[]}]}']]) },
    ],
    ["a broken answers file", { answers: "{" }],
  ])("stops at %s", (_, change) => expect(() => check(change)).toThrow(SourceError));

  it("matches the file the database test runs (pnpm --filter @autoverse/catalogue-import fixture:sql)", () => {
    expect(readFileSync(FIXTURE_SQL, "utf8")).toBe(fixtureSql());
  });
});
