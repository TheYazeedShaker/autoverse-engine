import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { modelIds, showroom } from "../fixture/showroom.mjs";
import { checkCars } from "./check.mjs";
import { readFolder } from "./folder.mjs";
import { FIXTURE_ANSWERS, FIXTURE_DATA } from "./fixture-sql.mjs";
import {
  afterPlan,
  asFile,
  checkSettings,
  differences,
  formatCheck,
  inOrderOf,
  reordered,
  withEdits,
} from "./settings-files.mjs";
import { emptySnapshot } from "./snapshot.mjs";

/** As jsonb gives an object back: the shorter keys first, then by letter. */
const asJsonb = (v) =>
  Array.isArray(v)
    ? v.map(asJsonb)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.entries(v)
            .sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1))
            .map(([k, x]) => [k, asJsonb(x)]),
        )
      : v;

const texts = () => readFolder(FIXTURE_DATA);
function database(stored = asJsonb) {
  const { plan } = checkCars({
    texts: texts(),
    answers: readFileSync(FIXTURE_ANSWERS, "utf8"),
    now: { hash: "", snapshot: { ...emptySnapshot(), showroom: showroom(), modelIds: modelIds() } },
  });
  const copy = structuredClone(plan);
  for (const t of ["configurator_configs", "configurator_cars"])
    for (const r of copy.inserts[t]) if (r.document) r.document = stored(r.document);
  return afterPlan(copy, emptySnapshot());
}
const of = (check, car) => check.cars.find((c) => c.car === car);

describe("the settings files, built from the database", () => {
  it("say what today's files say, for both sides of a car", () => {
    const check = checkSettings(texts(), database());
    const built = check.cars.filter((c) => c.built);
    expect(built.flatMap((c) => c.values)).toEqual([]);
    expect(new Set(built.map((c) => c.side))).toEqual(new Set(["main", "other"]));
    expect(of(check, "lumora/vela-3").otherFiles).toEqual([
      "exterior-manifest.json",
      "registry.json",
    ]);
  });

  it("names every value that differs, and a car the database lacks", () => {
    const db = database();
    const side = db.configuratorCars.find((c) => c.model_key === "vela-3" && c.is_main);
    const row = db.configs.find((c) => c.model_id === side.model_id);
    row.document = { ...row.document, ui: { ...row.document.ui, showShare: "changed" }, extra: 1 };
    db.configuratorCars = db.configuratorCars.filter((c) => c.model_key !== "orin-hybrid");
    const check = checkSettings(texts(), db);
    expect(
      of(check, "lumora/vela-3")
        .values.map((d) => d.path)
        .sort(),
    ).toEqual(["extra", "ui.showShare"]);
    expect(of(check, "lumora/orin-hybrid").problem).toMatch(/doesn't have this car/);
    expect(formatCheck(check)).toContain("ui.showShare: file");
  });

  it("uses the newest version", () => {
    const db = database();
    const side = db.configuratorCars.find((c) => c.model_key === "vela-3" && c.is_main);
    db.configs.unshift({ model_id: side.model_id, version: 2, document: { ui: {} } });
    expect(of(checkSettings(texts(), db), "lumora/vela-3").built).toBe(asFile({ ui: {} }));
  });
});

describe("comparing", () => {
  it("goes by the id of an item, and tells an order from a value", () => {
    const [a, b] = [
      { id: "a", n: 1 },
      { id: "b", n: 2 },
    ];
    expect(differences([a, b], [b, a]).map((d) => d.path)).toEqual([" (order)"]);
    expect(differences({ x: [a] }, { x: [{ ...a, n: 3 }] })).toEqual([
      { path: "x[a].n", file: 1, database: 3 },
    ]);
    expect(differences([1, 2], [2, 1]).map((d) => d.path)).toEqual(["[0]", "[1]"]);
    expect(differences({ x: null }, {})).toHaveLength(1);
  });

  it("finds an interior's views in another order", () => {
    const file = { interiors: [{ id: "tan", scenes: { FrontSeat: {}, BackSeat: {} } }] };
    expect(reordered(file, asJsonb(file))).toContain("interiors[tan].scenes");
    expect(reordered(file, structuredClone(file))).toEqual([]);
  });
});

describe("an edit", () => {
  const file = {
    ui: { showShare: true, fonts: { ui: "A" } },
    interiors: [{ id: "tan", scenes: { FrontSeat: {}, BackSeat: {} } }],
    interactions: [{ id: "doors", label: "Doors", folder: "D" }],
  };
  it("that changes nothing leaves the file letter for letter", () => {
    expect(asFile(withEdits(file, asJsonb(file)))).toBe(asFile(file));
  });
  it("changes what was edited, and never a section the pages don't edit", () => {
    const edited = asJsonb({
      ...file,
      interiors: [],
      ui: { fonts: { ui: "B" } },
      interactions: [
        { id: "trunk", label: "Trunk" },
        { ...file.interactions[0], label: "Door" },
      ],
    });
    const next = withEdits(file, edited);
    expect(next.interiors).toBe(file.interiors);
    expect(next.ui).toEqual({ fonts: { ui: "B" } });
    expect(next.interactions.map((i) => i.id)).toEqual(["trunk", "doors"]);
    expect(Object.keys(next.interactions[1])).toEqual(["id", "label", "folder"]);
    expect(inOrderOf({ b: 1, a: 1 }, { a: 2, c: 3, b: 2 })).toEqual({ b: 2, a: 2, c: 3 });
  });
});
