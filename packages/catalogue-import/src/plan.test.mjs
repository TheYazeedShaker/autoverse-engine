import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { modelIds, showroom } from "../fixture/showroom.mjs";
import { FIXTURE_ANSWERS, FIXTURE_DATA, FIXTURE_SQL, fixtureSql } from "./fixture-sql.mjs";
import { canonical, looseKey, stableId, toSlug } from "./ids.mjs";
import { planImport, readPrice, TABLES } from "./plan.mjs";
import { formatReport, isEmpty } from "./report.mjs";
import { emptySnapshot, snapshotExpression } from "./snapshot.mjs";
import { Answers, readAnswers, readFiles } from "./sources.mjs";
import { fingerprint, importScript, importStatements } from "./sql.mjs";

const files = () => readFiles(FIXTURE_DATA);
const answers = () => readAnswers(FIXTURE_ANSWERS);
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
    expect(plan.inserts.brand_markets).toHaveLength(1);
    expect(plan.inserts.brand_markets[0].live).toBe(false);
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

  it("takes from the showroom what only the showroom knows", () => {
    expect(car(plan.inserts.models, "vela-3")).toMatchObject({
      sale_status: "on_sale",
      enhanced_url: "https://enhanced.example.com/vela",
      name_ar: "فيلا 3",
    });
    expect(car(plan.inserts.models, "orin-hybrid").sale_status).toBe("coming_soon");
    expect(plan.inserts.trims.find((t) => t.slug === "trim").fuel).toBe("phev");
    expect(plan.inserts.trims.find((t) => t.slug === "ev").fuel).toBe("ev");
    expect(plan.inserts.option_assignments.find((o) => o.selectable === false)).toMatchObject({
      vocabulary_id: "ext-storm-grey",
      unavailable_reason_en: "Arrives in May",
    });
    expect(plan.inserts.option_prices.map((p) => p.price_amount)).toEqual([5000]);
  });

  it("writes no price the sources disagree on until the owner chooses", () => {
    expect(plan.inserts.trim_prices.map((p) => p.price_amount)).toEqual([1200000]);
    const chosen = planImport(files(), source(), { ...answers(), priceFrom: "showroom" });
    expect(chosen.inserts.trim_prices.map((p) => p.price_amount)).toEqual([1200000, 1500000]);
  });

  it("writes no price with no market", () => {
    const none = planImport(files(), source(), readAnswers(undefined));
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
      ),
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
    expect(formatReport(again)).toMatch(/Nothing to import/);
  });

  it("carries a change over, keeps ids, and adds a new version of the settings", () => {
    const changed = files();
    const vela = changed.brands[0].models[0];
    vela.car.grades[0].price = "1,250,000";
    vela.car.colors[0].hex = "#FFFFFF";
    const db = after(first);
    db.showroom.prices = [];
    const plan = planImport(changed, db, answers());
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
    expect(isEmpty(plan)).toBe(true);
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

describe("the SQL", () => {
  const plan = planImport(files(), source(), answers());

  it("never deletes, and never publishes", () => {
    const sql = importScript(plan, { "catalog.models": true }, "hash");
    expect(sql).not.toMatch(/\b(delete|truncate|drop|alter|grant)\b/i);
    expect(importStatements(plan)).not.toMatch(
      /"(published|live)":\s*(true|"live")|"publish_state":"published"/,
    );
  });

  it("only reads for a snapshot, and never a key or a booking", () => {
    const sql = snapshotExpression({
      "catalog.models": true,
      "brochures.model_ids": true,
      "ops.frame_keys": true,
    });
    expect(sql).not.toMatch(/wrapped_key|bookings|leads|insert|update|delete /i);
  });

  it("names the plan by what it writes", () => {
    expect(fingerprint(planImport(files(), source(), answers()))).toBe(fingerprint(plan));
    expect(
      fingerprint(planImport(files(), source(), { ...answers(), priceFrom: "showroom" })),
    ).not.toBe(fingerprint(plan));
  });

  it("can't be broken by a quote in a name", () => {
    const odd = files();
    odd.brands[0].name = "O'Lumora'); select 1; --";
    expect(importStatements(planImport(odd, source(), answers()))).toContain(
      "O''Lumora''); select 1; --",
    );
  });

  it("matches the file the database test runs (pnpm --filter @autoverse/catalogue-import fixture:sql)", () => {
    expect(readFileSync(FIXTURE_SQL, "utf8")).toBe(fixtureSql());
  });
});
