// @ts-check
// The dry run for editing a car's settings in the new admin: each car's settings file, built from what
// the database holds, against today's file. Pure and read-only: it has no way to write either of them.
//
// It asks three questions of every car today's configurator has, and lists every answer that isn't "same":
//   1. values: does the stored settings document say what the file says?
//   2. order: jsonb doesn't keep the order of an object's keys. Where does the file's order change, and
//      is it a place whose order the configurator's page goes by?
//   3. tables: do the trims, colours, interiors, prices and names, which have tables of their own, say
//      what the file says? They would be written into the file by a full publish, not by a settings edit.

/**
 * @typedef {import("./snapshot.mjs").Snapshot} Snapshot
 * @typedef {{ path: string, file: unknown, database: unknown }} Difference
 * @typedef {{ car: string, side: "main" | "other" | "none", built: string | null, problem?: string,
 *   identical: boolean, values: Difference[], order: string[], usedOrder: string[], keepsFile: boolean, tables: Difference[], otherFiles: string[] }} CarCheck
 * @typedef {{ cars: CarCheck[], strays: string[] }} SettingsCheck
 * @typedef {Record<string, unknown>} Obj
 */

/** What the Setup and the Interactions pages change. A settings edit would write these keys and no other. */
export const EDITED = /** @type {const} */ ([
  "ui",
  "defaults",
  "lightings",
  "defaults_lighting",
  "dayNight",
  "interactionBase",
  "interactions",
]);

/** Objects whose keys the configurator's page goes by in the order they are written: the first is where it starts. */
const USED_ORDER = /^interiors\[[^\]]*\]\.(themes|scenes)$/;

/** As today's server writes a file. @param {unknown} document */
export const asFile = (document) => `${JSON.stringify(document, null, 2)}\n`;

/** @param {unknown} v @returns {v is Obj} */
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
/** An item is named by its id where it has one, so a list that gained an item says which. @param {unknown} v @param {number} i */
const itemName = (v, i) => (isObject(v) && typeof v.id === "string" ? v.id : String(i));

/**
 * Every value two documents say differently. A list whose items have ids is compared by id, and a
 * different order of the same ids is one difference.
 * @param {unknown} file @param {unknown} database @param {string} [path] @returns {Difference[]}
 */
export function differences(file, database, path = "") {
  if (Array.isArray(file) && Array.isArray(database)) {
    const [a, b] = [file.map(itemName), database.map(itemName)];
    const named = new Set(a).size === a.length && new Set(b).size === b.length;
    if (!named)
      return JSON.stringify(file) === JSON.stringify(database) ? [] : [{ path, file, database }];
    /** @type {Difference[]} */
    const found = [];
    for (const id of new Set([...a, ...b]))
      found.push(...differences(file[a.indexOf(id)], database[b.indexOf(id)], `${path}[${id}]`));
    if (found.length === 0 && a.join("\n") !== b.join("\n"))
      found.push({ path: `${path} (order)`, file: a, database: b });
    return found;
  }
  if (isObject(file) && isObject(database)) {
    return [...new Set([...Object.keys(file), ...Object.keys(database)])].flatMap((k) =>
      differences(file[k], database[k], path ? `${path}.${k}` : k),
    );
  }
  return Object.is(file, database) ? [] : [{ path, file, database }];
}

/**
 * The objects both have whose keys are in another order.
 * @param {unknown} file @param {unknown} database @param {string} [path] @returns {string[]}
 */
export function reordered(file, database, path = "") {
  if (Array.isArray(file) && Array.isArray(database))
    return file.flatMap((v, i) => reordered(v, database[i], `${path}[${itemName(v, i)}]`));
  if (!isObject(file) || !isObject(database)) return [];
  const shared = Object.keys(file).filter((k) => k in database);
  const theirs = Object.keys(database).filter((k) => k in file);
  return [
    ...(shared.join("\n") === theirs.join("\n") ? [] : [path || "(the whole file)"]),
    ...shared.flatMap((k) => reordered(file[k], database[k], path ? `${path}.${k}` : k)),
  ];
}

/**
 * `next`'s values in `file`'s order: what both have stays where it is, and what is new goes last.
 * @param {unknown} file @param {unknown} next @returns {unknown}
 */
export function inOrderOf(file, next) {
  if (Array.isArray(next)) {
    const was = Array.isArray(file) ? file : [];
    return next.map((v, i) =>
      inOrderOf(
        isObject(v) && v.id !== undefined ? was.find((w) => isObject(w) && w.id === v.id) : was[i],
        v,
      ),
    );
  }
  if (!isObject(next)) return next;
  const was = isObject(file) ? file : {};
  const keys = [
    ...Object.keys(was).filter((k) => k in next),
    ...Object.keys(next).filter((k) => !(k in was)),
  ];
  return Object.fromEntries(keys.map((k) => [k, inOrderOf(was[k], next[k])]));
}

/**
 * How a settings edit would change a file: only the keys the two pages edit, everything else as it is.
 * @param {Obj} file @param {Obj} edited
 */
export const withEdits = (file, edited) => {
  const next = { ...file };
  for (const key of EDITED) if (key in edited) next[key] = inOrderOf(file[key], edited[key]);
  return next;
};

/** @param {unknown} v @returns {Obj[]} */
const listOf = (v) => (Array.isArray(v) ? v.filter(isObject) : []);
/** @param {unknown} v */
const asPrice = (v) => {
  const text = String(v ?? "")
    .replaceAll(",", "")
    .trim();
  return text === "" || Number.isNaN(Number(text)) ? null : Number(text);
};
/** @param {unknown} v */
const swatches = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => String(x).toLowerCase());

/**
 * What the tables say of one side of a car, against its file. The tables hold one version of a car's
 * names, colours and trims, the main side's, so a second side is compared with that too.
 * @param {Snapshot} db @param {import("./snapshot.mjs").DbConfiguratorCar} side @param {Obj} file
 * @param {{ name: string, carBaseUrl?: unknown, brandName: string }} listed @returns {Difference[]}
 */
function tablesAgainst(db, side, file, listed) {
  /** @type {Difference[]} */
  const found = [];
  /** @param {string} path @param {unknown} a @param {unknown} b */
  const say = (path, a, b) => {
    if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null))
      found.push({ path, file: a ?? null, database: b ?? null });
  };
  say("brands.json: the brand's name", listed.brandName, side.brand_name);
  say("brands.json: the car's name", listed.name, side.model_name);
  say("brands.json: frames address", listed.carBaseUrl || null, side.frames_url);
  const keys = db.legacyIds.filter((l) => l.system === "nmesis" && l.model_id === side.model_id);
  const hidden = isObject(file.ui) && file.ui.showPrice === false;

  const trims = db.trims
    .filter((t) => t.model_id === side.model_id)
    .sort((a, b) => a.order_index - b.order_index);
  /** @param {string} id */
  const trimKey = (id) => keys.find((l) => l.kind === "trim" && l.trim_id === id)?.legacy_key ?? id;
  const grades = listOf(file.grades);
  say(
    "trims, in order",
    grades.map((g) => g.id),
    trims.map((t) => trimKey(t.id)),
  );
  for (const g of grades) {
    const trim = trims.find((t) => trimKey(t.id) === g.id);
    if (!trim) continue;
    const at = `trim ${g.id}`;
    say(`${at}: name`, g.label, trim.name_en);
    if (g.labelAr) say(`${at}: Arabic name`, g.labelAr, trim.name_ar);
    // A hidden price is a filler nobody sees, and is never brought in: it isn't a difference.
    const price = db.trimPrices.find(
      (p) => p.trim_id === trim.id && p.market_code === side.market_code,
    );
    if (!hidden) say(`${at}: price`, asPrice(g.price) || null, price?.price_amount ?? null);
    else if (price) say(`${at}: price, hidden in the configurator`, null, price.price_amount);
  }
  for (const [list, kind, legacy, ids] of /** @type {const} */ ([
    ["colors", "exterior_color", "colour", "colorIds"],
    ["interiors", "interior_color", "interior", "interiorIds"],
  ])) {
    const options = db.options
      .filter((o) => o.model_id === side.model_id && o.kind === kind)
      .sort((a, b) => a.order_index - b.order_index);
    /** @param {string} id */
    const optionKey = (id) =>
      keys.find((l) => l.kind === legacy && l.vocabulary_id === id)?.legacy_key ?? id;
    const items = listOf(file[list]);
    /** @param {unknown} id */
    const on = (id) =>
      grades.filter((g) => !Array.isArray(g[ids]) || g[ids].includes(id)).map((g) => g.id);
    say(
      `${legacy}s, in order`,
      items.map((x) => x.id),
      options.map((o) => optionKey(o.vocabulary_id)),
    );
    for (const x of items) {
      const o = options.find((y) => optionKey(y.vocabulary_id) === x.id);
      if (!o) continue;
      const at = `${legacy} ${x.id}`;
      say(`${at}: name`, x.label, o.display_en);
      if (x.labelAr) say(`${at}: Arabic name`, x.labelAr, o.display_ar);
      say(
        `${at}: swatch`,
        swatches(x.hex),
        swatches([o.swatch_hex, o.swatch_hex_2].filter(Boolean)),
      );
      say(`${at}: can be ordered`, x.available !== false, o.selectable);
      say(
        `${at}: offered on`,
        on(x.id),
        o.all_trims
          ? grades.map((g) => g.id)
          : trims.filter((t) => o.trim_ids?.includes(t.id)).map((t) => trimKey(t.id)),
      );
    }
  }
  return found;
}

/**
 * @param {ReadonlyMap<string, string>} texts Today's files, by their path in the data folder.
 * @param {Snapshot} db What public.catalogue_import_snapshot() returned.
 * @returns {SettingsCheck}
 */
export function checkSettings(texts, db) {
  /** @type {{ brands: Array<{ id: string, name: string, models: Array<{ id: string, name: string, carBaseUrl?: unknown }> }> }} */
  const index = JSON.parse(texts.get("brands.json") ?? '{"brands":[]}');
  /** @type {Set<string>} */
  const known = new Set();
  const cars = index.brands.flatMap((brand) =>
    brand.models.map((model) => {
      const car = `${brand.id}/${model.id}`;
      const own = `configs/${car}`;
      known.add(`${own}.json`);
      const otherFiles = [...texts.keys()]
        .filter(
          (f) =>
            f.startsWith(`${own}-`) &&
            /^-(registry|[a-z]+-manifest)\.json$/.test(f.slice(own.length)),
        )
        .map((f) => f.slice(own.length + 1))
        .sort();
      for (const f of otherFiles) known.add(`${own}-${f}`);
      const side = db.configuratorCars.find(
        (c) => c.brand_key === brand.id && c.model_key === model.id,
      );
      /** @type {CarCheck} */
      const check = {
        car,
        side: side ? (side.is_main ? "main" : "other") : "none",
        built: null,
        identical: false,
        values: [],
        order: [],
        usedOrder: [],
        keepsFile: false,
        tables: [],
        otherFiles,
      };
      if (!side) return { ...check, problem: "the database doesn't have this car" };
      const document = side.is_main
        ? db.configs
            .filter((c) => c.model_id === side.model_id)
            .sort((a, b) => b.version - a.version)[0]?.document
        : side.document;
      const text = texts.get(`${own}.json`);
      if (text === undefined) return { ...check, problem: "it has no settings file today" };
      if (!isObject(document))
        return { ...check, problem: "the database has no settings for this car" };
      /** @type {Obj} */
      const file = JSON.parse(text);
      const order = reordered(file, document);
      const built = asFile(document);
      return {
        ...check,
        built,
        identical: built === text,
        values: differences(file, document),
        order,
        usedOrder: order.filter((p) => USED_ORDER.test(p)),
        keepsFile: asFile(withEdits(file, document)) === text,
        tables: tablesAgainst(db, side, file, { ...model, brandName: brand.name }),
      };
    }),
  );
  return {
    cars,
    strays: [...texts.keys()].filter((f) => f.startsWith("configs/") && !known.has(f)).sort(),
  };
}

/**
 * An applied plan as the snapshot taken right after it, for a run with no database at hand.
 * @param {{ inserts: Record<string, any[]> }} plan @param {Snapshot} empty @returns {Snapshot}
 */
export const afterPlan = ({ inserts }, empty) => ({
  ...empty,
  brands: inserts.brands ?? [],
  markets: inserts.brand_markets ?? [],
  models: inserts.models ?? [],
  trims: inserts.trims ?? [],
  trimPrices: inserts.trim_prices ?? [],
  vocabulary: inserts.vocabulary_registry ?? [],
  options: inserts.option_assignments ?? [],
  optionPrices: inserts.option_prices ?? [],
  configs: inserts.configurator_configs ?? [],
  configuratorCars: inserts.configurator_cars ?? [],
  legacyIds: inserts.legacy_ids ?? [],
});

const plural = (/** @type {number} */ n, /** @type {string} */ word) =>
  `${n} ${word}${n === 1 ? "" : "s"}`;
/** @param {Difference} d */
const line = (d) =>
  `    ${d.path}: file ${JSON.stringify(d.file)}, database ${JSON.stringify(d.database)}`;

/** @param {SettingsCheck} check */
export function formatCheck({ cars, strays }) {
  const built = cars.filter((c) => c.built !== null);
  const out = [
    `Cars in today's configurator: ${cars.length}. Files built from the database: ${built.length}.`,
    `  the same values as today's file: ${built.filter((c) => c.values.length === 0).length}`,
    `  the same, letter for letter: ${built.filter((c) => c.identical).length}`,
    `  a list the page goes by would change its order: ${built.filter((c) => c.usedOrder.length > 0).length}`,
    `  writing only the edited sections into today's file, with nothing edited, leaves it letter for letter: ${built.filter((c) => c.keepsFile).length}`,
    `  the tables say something else than the file: ${built.filter((c) => c.tables.length > 0).length}`,
    "",
  ];
  for (const c of cars) {
    const says = [
      c.problem,
      c.values.length > 0 ? plural(c.values.length, "value") : null,
      c.usedOrder.length > 0
        ? `${plural(c.usedOrder.length, "list")} the page goes by in order`
        : null,
      c.tables.length > 0 ? `${c.tables.length} in the tables` : null,
      c.order.length > 0 ? `key order only: ${plural(c.order.length, "place")}` : null,
    ].filter(Boolean);
    out.push(`${c.car} (${c.side}): ${says.join("; ") || "the same"}`);
    if (c.values.length > 0) out.push("  values", ...c.values.map(line));
    if (c.usedOrder.length > 0)
      out.push("  order the page goes by", ...c.usedOrder.map((p) => `    ${p}`));
    if (c.tables.length > 0) out.push("  tables", ...c.tables.map(line));
  }
  const kinds = [...new Set(cars.flatMap((c) => c.otherFiles))].sort();
  out.push(
    "",
    `Files the database doesn't hold: ${kinds.map((k) => `${k} for ${plural(cars.filter((c) => c.otherFiles.includes(k)).length, "car")}`).join(", ") || "none"}.`,
    ...strays.map((f) => `${f}: a file for no car in brands.json`),
  );
  return `${out.join("\n")}\n`;
}
