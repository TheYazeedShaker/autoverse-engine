// @ts-check
// The plan: today's data against what the database holds. Pure, so every rule is unit tested.
//
// The rules (docs/runbooks/catalogue-import.md says them in full):
//   - it adds rows and updates rows it added itself. It never deletes, and never touches a row made
//     in the Engine, a published car or a deleted one;
//   - everything it adds is draft, and a market it adds is not live;
//   - what it can't place is listed, never guessed.
import { canonical, isSlug, looseKey, stableId, toSlug } from "./ids.mjs";

/**
 * @typedef {import("./sources.mjs").Files} Files
 * @typedef {import("./sources.mjs").Car} Car
 * @typedef {import("./sources.mjs").AnswersFile} AnswersFile
 * @typedef {import("./snapshot.mjs").Snapshot} Snapshot
 * @typedef {Record<string, unknown> & { id: string }} Row
 * @typedef {"brands" | "brand_markets" | "models" | "trims" | "vocabulary_registry" | "option_assignments" | "trim_prices" | "option_prices" | "configurator_configs" | "legacy_ids"} Table
 * @typedef {{ found: number, added: number, changed: number, same: number }} Count
 * @typedef {"brands" | "models" | "trims" | "colours" | "interiors" | "trim prices" | "option prices" | "markets" | "settings documents" | "crosswalk keys"} Kind
 * @typedef {{ counts: Record<Kind, Count>, unmapped: string[], disagreements: string[], needsOwner: string[], changes: string[], kept: string[], notes: string[] }} Report
 * @typedef {{ inserts: Record<Table, Row[]>, updates: Record<Table, Row[]>, report: Report }} Plan
 * @typedef {{ row: Row, before: Row | undefined, legacyKey: string }} StagedTrim
 * @typedef {{ row: Row & { vocabulary_id: string, kind: string }, legacyKey: string, label: string, swatch: string, trimIds: string[] }} StagedOption
 * @typedef {{ label: string, brandId: string, brandKey: string, modelKey: string, modelId: string, row: Row, before: Row | undefined, open: boolean, trims: StagedTrim[], options: StagedOption[], prices: Map<string, { trim: StagedTrim, market: string, configurator?: number, showroom?: number }> }} StagedCar
 */

/** Order matters: a row is written after the rows it points at. */
export const TABLES = /** @type {const} */ ([
  "brands",
  "brand_markets",
  "models",
  "trims",
  "vocabulary_registry",
  "option_assignments",
  "trim_prices",
  "option_prices",
  "configurator_configs",
  "legacy_ids",
]);

/** The showroom's powertrain words, as fuel keys of the vocabulary registry. */
const FUELS = /** @type {Record<string, string>} */ ({
  phev: "phev",
  bev: "ev",
  ev: "ev",
  hev: "hybrid",
  hybrid: "hybrid",
  petrol: "petrol",
  diesel: "diesel",
});

const OPTION_KINDS = /** @type {const} */ ([
  {
    list: "colors",
    ids: "colorIds",
    kind: "exterior_color",
    legacy: "colour",
    count: "colours",
    prefix: "ext",
  },
  {
    list: "interiors",
    ids: "interiorIds",
    kind: "interior_color",
    legacy: "interior",
    count: "interiors",
    prefix: "int",
  },
]);

const MAX_DOCUMENT_BYTES = 1_000_000;
const MAX_PRICE = 9_999_999_999.99;

/**
 * "1,234,000" as a number; null when there is no price; undefined when it can't be read.
 * @param {string | number | null | undefined} value
 */
export function readPrice(value) {
  const text = String(value ?? "").trim();
  if (text === "") return null;
  if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d{1,2})?$/.test(text)) return undefined;
  const amount = Number(text.replaceAll(",", ""));
  return amount > 0 && amount <= MAX_PRICE ? amount : undefined;
}

/** public.models' own rule for asset_base_path, so a bad address is listed, not a failed run. @param {string} value */
const isAssetBase = (value) =>
  value.length <= 1024 &&
  !/[\s\\\p{Cc}]/u.test(value) &&
  !/(^|\/)\.\.?(\/|$)/.test(value) &&
  /^https:\/\/[A-Za-z0-9.-]+(:\d{1,5})?\//.test(value);

/** @param {string | null | undefined} value */
const isHttps = (value) =>
  !!value && value.length <= 2048 && /^https:\/\/[A-Za-z0-9.-]+(:\d{1,5})?(\/\S*)?$/.test(value);

/** @param {unknown} value */
const swatchOf = (value) => (Array.isArray(value) ? value : value ? [value] : []).map(String);

/**
 * @param {Files} files
 * @param {Snapshot} db
 * @param {AnswersFile} answers
 * @returns {Plan}
 */
export function planImport(files, db, answers) {
  const zero = () => ({ found: 0, added: 0, changed: 0, same: 0 });
  /** @type {Report} */
  const report = {
    counts: {
      brands: zero(),
      models: zero(),
      trims: zero(),
      colours: zero(),
      interiors: zero(),
      "trim prices": zero(),
      "option prices": zero(),
      markets: zero(),
      "settings documents": zero(),
      "crosswalk keys": zero(),
    },
    unmapped: [],
    disagreements: [],
    needsOwner: [],
    changes: [],
    kept: [],
    notes: [],
  };
  const empty = () =>
    /** @type {Record<Table, Row[]>} */ (
      /** @type {unknown} */ (Object.fromEntries(TABLES.map((t) => [t, []])))
    );
  const inserts = empty();
  const updates = empty();
  const { unmapped, disagreements, needsOwner, changes, kept, notes } = report;

  /**
   * Add a row, or update the fields the source owns.
   * @param {Table} table @param {Kind} count @param {string} label @param {Row} row
   * @param {Record<string, unknown> | undefined} before @param {string[]} fields
   */
  function put(table, count, label, row, before, fields) {
    const c = report.counts[count];
    if (!before) {
      inserts[table].push(row);
      c.added += 1;
      return;
    }
    const changed = fields.filter(
      (f) => canonical(before[f] ?? null) !== canonical(row[f] ?? null),
    );
    if (changed.length === 0) {
      c.same += 1;
      return;
    }
    c.changed += 1;
    updates[table].push(/** @type {Row} */ ({ ...before, ...row }));
    for (const f of changed) {
      changes.push(
        `${label}: ${f} ${JSON.stringify(before[f] ?? null)} -> ${JSON.stringify(row[f] ?? null)}`,
      );
    }
  }

  // ----- the crosswalk -----
  /** @param {string} system @param {string} kind @param {string} scope @param {string} key */
  const legacyKey = (system, kind, scope, key) => JSON.stringify([system, kind, scope, key]);
  /** @type {Map<string, { brand_id: string, model_id: string | null, trim_id: string | null, vocabulary_id: string | null }>} */
  const crosswalk = new Map();
  /** @param {{ kind: string, brand_id: string, model_id: string | null }} l */
  const scopeOf = (l) =>
    l.kind === "brand" || l.kind === "cdn_prefix"
      ? ""
      : l.kind === "model"
        ? l.brand_id
        : (l.model_id ?? "");
  for (const l of db.legacyIds)
    crosswalk.set(legacyKey(l.system, l.kind, scopeOf(l), l.legacy_key), l);
  /** Every key today's data still has, to say what it no longer does. @type {Set<string>} */
  const seen = new Set();

  /**
   * @param {"nmesis" | "showcase"} system @param {string} kind @param {string} key
   * @param {{ brand_id: string, model_id?: string, trim_id?: string, vocabulary_id?: string }} to
   * @param {string} label
   */
  function link(system, kind, key, to, label) {
    const target = {
      brand_id: to.brand_id,
      model_id: to.model_id ?? null,
      trim_id: to.trim_id ?? null,
      vocabulary_id: to.vocabulary_id ?? null,
    };
    const k = legacyKey(system, kind, scopeOf({ kind, ...target }), key);
    seen.add(k);
    const c = report.counts["crosswalk keys"];
    c.found += 1;
    const now = crosswalk.get(k);
    if (now) {
      const same = /** @type {const} */ ([
        "brand_id",
        "model_id",
        "trim_id",
        "vocabulary_id",
      ]).every((f) => (now[f] ?? null) === target[f]);
      if (same) c.same += 1;
      else
        unmapped.push(
          `${label}: the ${system} ${kind} key already belongs to something else, left as it is`,
        );
      return;
    }
    crosswalk.set(k, target);
    c.added += 1;
    inserts.legacy_ids.push({
      id: stableId("legacy", k),
      system,
      kind,
      legacy_key: key,
      ...target,
    });
  }

  // ----- the brands, markets and cars of the configurator's files -----
  /** @type {Map<string, StagedCar>} */
  const cars = new Map();
  /** brand id | market code -> currency @type {Map<string, string>} */
  const currencies = new Map(db.markets.map((m) => [`${m.brand_id}|${m.market_code}`, m.currency]));
  /** @type {Map<string, string>} */
  const vocabulary = new Map(db.vocabulary.map((v) => [v.id, v.kind]));
  /** @type {Map<string, string>} */
  const brandIds = new Map();

  for (const brand of files.brands) {
    report.counts.brands.found += 1;
    const id = stableId("brand", brand.id);
    const linked = crosswalk.get(legacyKey("nmesis", "brand", "", brand.id));
    const before = db.brands.find((b) => (linked ? b.id === linked.brand_id : b.slug === brand.id));
    if (before?.deleted_at) {
      kept.push(
        `${brand.id}: the brand is deleted in the Engine, so it and its cars are left alone`,
      );
      continue;
    }
    if (before && before.id !== id) {
      report.counts.brands.same += 1;
      notes.push(`${brand.id}: the Engine already has this brand. It is linked, not changed`);
    } else {
      put(
        "brands",
        "brands",
        brand.id,
        { id, slug: before?.slug ?? brand.id, name: brand.name, status: before?.status ?? "draft" },
        before,
        // A live brand's name is on its public page.
        before?.status === "live" ? [] : ["name"],
      );
    }
    const brandId = before?.id ?? id;
    brandIds.set(brand.id, brandId);
    link("nmesis", "brand", brand.id, { brand_id: brandId }, brand.id);

    const said = answers.brands[brand.id];
    for (const m of said?.markets ?? []) {
      report.counts.markets.found += 1;
      const key = `${brandId}|${m.code}`;
      const currency = currencies.get(key);
      if (currency !== undefined) {
        report.counts.markets.same += 1;
        if (currency !== m.currency) {
          disagreements.push(
            `${brand.id}, market ${m.code}: the Engine says ${currency}, the answers file ${m.currency}. The Engine's is kept`,
          );
        }
        continue;
      }
      currencies.set(key, m.currency);
      report.counts.markets.added += 1;
      inserts.brand_markets.push({
        id: stableId("market", brand.id, m.code),
        brand_id: brandId,
        market_code: m.code,
        currency: m.currency,
        locale: m.locale,
        rtl: m.rtl,
        live: false,
      });
    }
    const market = said?.configuratorMarket;
    const priced = market !== undefined && currencies.has(`${brandId}|${market}`);
    if (market !== undefined && !priced) {
      needsOwner.push(
        `${brand.id}: configuratorMarket is ${market}, but the brand has no such market. Add it under "markets"`,
      );
    }
    for (const key of Object.keys(said?.models ?? {})) {
      if (!brand.models.some((m) => m.id === key)) {
        needsOwner.push(
          `${brand.id}/${key}: the answers file names this car, but today's data has no such car`,
        );
      }
    }

    let unpriced = 0;
    brand.models.forEach((model, index) => {
      const label = `${brand.id}/${model.id}`;
      report.counts.models.found += 1;
      const mid = stableId("model", brand.id, model.id);
      const mlink = crosswalk.get(legacyKey("nmesis", "model", brandId, model.id));
      const was = db.models.find((m) =>
        mlink ? m.id === mlink.model_id : m.brand_id === brandId && m.slug === model.id,
      );
      const modelId = was?.id ?? mid;
      link("nmesis", "model", model.id, { brand_id: brandId, model_id: modelId }, label);

      // The prefix the server signs and serves frames under. The key is stored as it is today.
      let base = model.carBaseUrl ?? null;
      if (base && isAssetBase(base)) {
        const prefix = decodeURI(new URL(base).pathname).replace(/^\/+/, "");
        if (prefix)
          link(
            "nmesis",
            "cdn_prefix",
            prefix,
            { brand_id: brandId, model_id: modelId },
            `${label}, its frames folder`,
          );
      } else {
        unmapped.push(
          `${label}: ${base ? "its frames address can't be stored as it is written" : "it has no frames address"}`,
        );
        base = null;
      }

      const stop = was?.deleted_at
        ? "the car is deleted in the Engine"
        : was && was.publish_state !== "draft"
          ? `the car is ${was.publish_state} in the Engine`
          : was && was.id !== mid
            ? "the car was made in the Engine"
            : undefined;
      if (stop) {
        report.counts.models.same += 1;
        kept.push(`${label}: ${stop}, so it is linked and nothing on it is changed`);
      }
      const nameAr = said?.models[model.id]?.nameAr;
      // English stands in for a missing Arabic name (the column can't be empty). A name someone has
      // since written in the Engine is kept.
      const standIn = !was || was.name_ar === was.name_en;
      /** @type {StagedCar} */
      const car = {
        label,
        brandId,
        brandKey: brand.id,
        modelKey: model.id,
        modelId,
        before: was,
        open: !stop,
        row: {
          id: modelId,
          brand_id: brandId,
          slug: was?.slug ?? model.id,
          name_en: model.name,
          name_ar: nameAr ?? (standIn ? model.name : was.name_ar),
          order_index: index,
          asset_base_path: base,
          sale_status: was?.sale_status ?? "on_sale",
          enhanced_url: was?.enhanced_url ?? null,
          publish_state: "draft",
        },
        trims: [],
        options: [],
        prices: new Map(),
      };
      cars.set(label, car);
      if (stop) return;
      if (car.row.name_ar === car.row.name_en) {
        needsOwner.push(`${label}: no Arabic name in today's data; the English one stands in`);
      }
      if (!model.car) {
        unmapped.push(
          `${label}: ${model.problem ?? "its config can't be read"}, so only its name is imported`,
        );
        return;
      }
      stageTrims(car, model.car);
      stageOptions(car, model.car);
      stageDocument(car, model.car);
      for (const g of model.car.grades ?? []) {
        const trim = car.trims.find((t) => t.legacyKey === g.id);
        if (!trim) continue;
        const amount = readPrice(g.price);
        if (amount === null) continue;
        report.counts["trim prices"].found += 1;
        if (amount === undefined) {
          unmapped.push(
            `${label}, trim ${g.id}: the price ${JSON.stringify(g.price)} can't be read as an amount`,
          );
        } else if (!priced || market === undefined) {
          unpriced += 1;
        } else {
          car.prices.set(`${trim.row.id}|${market}`, { trim, market, configurator: amount });
        }
      }
    });
    if (unpriced > 0) {
      needsOwner.push(
        `${brand.id}: ${unpriced} prices have no market or currency in today's data, so they are not imported. Say which market they are for (configuratorMarket)`,
      );
    }
  }
  for (const key of Object.keys(answers.brands)) {
    if (!files.brands.some((b) => b.id === key)) {
      needsOwner.push(
        `${key}: the answers file names this brand, but today's data has no such brand`,
      );
    }
  }

  /** @param {StagedCar} car @param {Car} source */
  function stageTrims(car, source) {
    (source.grades ?? []).forEach((g, index) => {
      report.counts.trims.found += 1;
      const label = `${car.label}, trim ${g.id}`;
      const slug = toSlug(g.id);
      const known = crosswalk.get(legacyKey("nmesis", "trim", car.modelId, g.id));
      const before = db.trims.find((t) =>
        known ? t.id === known.trim_id : t.model_id === car.modelId && t.slug === slug,
      );
      if (!isSlug(slug) || (!before && car.trims.some((t) => t.row.slug === slug))) {
        unmapped.push(`${label}: its id gives no name of its own in the Engine ("${slug}")`);
        return;
      }
      const id = before?.id ?? stableId("trim", car.brandKey, car.modelKey, g.id);
      car.trims.push({
        legacyKey: g.id,
        before,
        row: {
          id,
          brand_id: car.brandId,
          model_id: car.modelId,
          slug: before?.slug ?? slug,
          name_en: g.label,
          name_ar: g.labelAr || g.label,
          fuel: before?.fuel ?? null,
          order_index: index,
          publish_state: "draft",
        },
      });
      link(
        "nmesis",
        "trim",
        g.id,
        { brand_id: car.brandId, model_id: car.modelId, trim_id: id },
        label,
      );
    });
  }

  /** @param {StagedCar} car @param {Car} source */
  function stageOptions(car, source) {
    for (const k of OPTION_KINDS) {
      (source[k.list] ?? []).forEach((o, index) => {
        report.counts[k.count].found += 1;
        const label = `${car.label}, ${k.legacy} ${o.id}`;
        const known = crosswalk.get(legacyKey("nmesis", k.legacy, car.modelId, o.id));
        const slug = toSlug(o.id);
        const vocabularyId = known?.vocabulary_id ?? `${k.prefix}-${slug}`;
        const taken = car.options.some((x) => x.row.vocabulary_id === vocabularyId);
        const otherKind = vocabulary.has(vocabularyId) && vocabulary.get(vocabularyId) !== k.kind;
        if (!slug || vocabularyId.length > 63 || taken || otherKind) {
          unmapped.push(
            `${label}: its id gives no name of its own in the Engine ("${vocabularyId}")`,
          );
          return;
        }
        // Offered on a trim when the trim lists it, or lists nothing at all (null: every one).
        const grades = source.grades ?? [];
        const offered = grades
          .filter((g) => !g[k.ids] || g[k.ids]?.includes(o.id))
          .map((g) => g.id);
        const trimIds = car.trims.filter((t) => offered.includes(t.legacyKey)).map((t) => t.row.id);
        if (grades.length > 0 && trimIds.length === 0) {
          unmapped.push(
            `${label}: no trim offers it, so visitors never see it. It stays in the car's settings document only`,
          );
          return;
        }
        if (!vocabulary.has(vocabularyId)) {
          vocabulary.set(vocabularyId, k.kind);
          inserts.vocabulary_registry.push({
            id: vocabularyId,
            kind: k.kind,
            display_en: o.label,
            display_ar: o.labelAr || o.label,
          });
        }
        const [hex, hex2] = swatchOf(o.hex);
        const allTrims = trimIds.length === car.trims.length;
        const before = db.options.find(
          (x) =>
            x.model_id === car.modelId && x.kind === k.kind && x.vocabulary_id === vocabularyId,
        );
        car.options.push({
          legacyKey: o.id,
          label: o.label,
          swatch: swatchOf(o.hex).join(",").toLowerCase(),
          trimIds,
          row: {
            id: before?.id ?? stableId("option", car.brandKey, car.modelKey, k.kind, o.id),
            brand_id: car.brandId,
            model_id: car.modelId,
            kind: k.kind,
            vocabulary_id: vocabularyId,
            display_en: o.label,
            display_ar: o.labelAr || o.label,
            swatch_hex: hex ?? null,
            swatch_hex_2: hex2 ?? null,
            all_trims: allTrims,
            trim_ids: allTrims ? null : trimIds,
            order_index: index,
            selectable: before?.selectable ?? o.available !== false,
            unavailable_reason_en: before?.unavailable_reason_en ?? null,
          },
        });
        link(
          "nmesis",
          k.legacy,
          o.id,
          { brand_id: car.brandId, model_id: car.modelId, vocabulary_id: vocabularyId },
          label,
        );
      });
    }
  }

  /** The whole file is kept, so nothing without a column of its own is lost. @param {StagedCar} car @param {Car} source */
  function stageDocument(car, source) {
    const c = report.counts["settings documents"];
    c.found += 1;
    const text = JSON.stringify(source);
    if (Buffer.byteLength(text) > MAX_DOCUMENT_BYTES || text.includes("\\u0000")) {
      unmapped.push(
        `${car.label}: its settings document is too large, or holds a character the database refuses`,
      );
      return;
    }
    const latest = db.configs.find((x) => x.model_id === car.modelId);
    if (latest && canonical(latest.document) === canonical(source)) {
      c.same += 1;
      return;
    }
    const version = (latest?.version ?? 0) + 1;
    if (latest) {
      c.changed += 1;
      changes.push(`${car.label}: its settings changed, saved as version ${version}`);
    } else c.added += 1;
    inserts.configurator_configs.push({
      id: stableId("config", car.modelId, String(version)),
      brand_id: car.brandId,
      model_id: car.modelId,
      version,
      document: source,
    });
  }

  // ----- the showroom's catalogue (catalog.*) -----
  /** @type {Map<string, { option: StagedOption, car: StagedCar, market: string, amount: number }>} */
  const optionPrices = new Map();
  const show = db.showroom;
  if (!show)
    notes.push(
      "The showroom's own tables (catalog.*) are not in this database, so only the configurator's files were read",
    );
  for (const s of show?.models ?? []) {
    const name = `showroom car ${s.brand}/${s.id}`;
    if (!brandIds.has(s.brand)) {
      unmapped.push(`${name}: no such brand in the configurator's data`);
      continue;
    }
    const said = Object.entries(answers.brands[s.brand]?.models ?? {}).filter(
      ([, a]) => a.showroomModel === s.id,
    );
    const listed = (db.modelIds ?? []).filter(
      (r) => r.brand_id === s.brand && r.catalog_model_id === s.id,
    );
    /** @type {Array<{ model: string, trim: string | null }>} */
    const pairs =
      said.length > 0
        ? said.map(([model]) => ({ model, trim: null }))
        : listed.length > 0
          ? listed.map((r) => ({ model: r.admin_model_id, trim: r.trim_of?.trim ?? null }))
          : [{ model: s.id, trim: null }];
    const found = pairs.flatMap((p) => {
      const car = cars.get(`${s.brand}/${p.model}`);
      return car ? [{ car, trim: p.trim }] : [];
    });
    const [first] = found;
    if (!first) {
      unmapped.push(
        `${name}: no such car in the configurator's data. Say which one it is (showroomModel)`,
      );
      continue;
    }
    if (found.length === 1 && first.trim === null) {
      link(
        "showcase",
        "model",
        s.id,
        { brand_id: first.car.brandId, model_id: first.car.modelId },
        name,
      );
    } else {
      unmapped.push(
        `${name}: it is one car in the showroom and ${found.map((f) => f.car.modelKey).join(" + ")} here. Each trim is matched, but the car's own key can point at only one`,
      );
    }
    if (s.status === "hidden")
      notes.push(`${name}: hidden in the showroom. It is imported as a draft like the rest`);
    const open = found.filter((f) => f.car.open);
    for (const { car } of open) {
      car.row.sale_status = s.coming_soon || s.status === "coming_soon" ? "coming_soon" : "on_sale";
      if (isHttps(s.enhanced_url)) car.row.enhanced_url = s.enhanced_url;
      else if (s.enhanced_url) unmapped.push(`${name}: its Enhanced link is not an https address`);
      if (found.length === 1 && looseKey(s.name) !== looseKey(String(car.row.name_en))) {
        disagreements.push(
          `${car.label}, name: configurator "${car.row.name_en}", showroom "${s.name}". The configurator's is used`,
        );
      }
    }
    if (show && open.length > 0) readShowroomCar(show, s.id, name, open);
  }

  /** @param {NonNullable<Snapshot["showroom"]>} from @param {string} key @param {string} name @param {Array<{ car: StagedCar, trim: string | null }>} found */
  function readShowroomCar(from, key, name, found) {
    /** showroom trim id -> ours @type {Map<string, { car: StagedCar, trim: StagedTrim }>} */
    const trims = new Map();
    for (const t of from.trims.filter((x) => x.model_id === key)) {
      const hit = found.flatMap(({ car, trim: only }) => {
        if (only !== null && only !== t.id) return [];
        const said = answers.brands[car.brandKey]?.models[car.modelKey]?.showroomTrims[t.id];
        const match =
          said !== undefined
            ? car.trims.find((x) => x.legacyKey === said)
            : (car.trims.find(
                (x) =>
                  looseKey(x.legacyKey) === looseKey(t.id) ||
                  looseKey(String(x.row.name_en)) === looseKey(t.name),
              ) ??
              // The registry says this car is this one trim, and the car has one trim.
              (only !== null && car.trims.length === 1 ? car.trims[0] : undefined));
        return match ? [{ car, trim: match }] : [];
      })[0];
      if (!hit) {
        unmapped.push(
          `${name}, trim ${t.id} ("${t.name}"): the configurator has ${found.map((f) => f.car.trims.map((x) => `"${x.row.name_en}"`).join(", ") || "no trims").join(" / ")}. Say which one it is (showroomTrims)`,
        );
        continue;
      }
      if ([...trims.values()].some((x) => x.trim === hit.trim)) {
        unmapped.push(
          `${name}, trim ${t.id}: ${hit.car.label} trim ${hit.trim.legacyKey} is already matched to another showroom trim`,
        );
        continue;
      }
      trims.set(t.id, hit);
      link(
        "showcase",
        "trim",
        t.id,
        { brand_id: hit.car.brandId, model_id: hit.car.modelId, trim_id: hit.trim.row.id },
        `${name}, trim ${t.id}`,
      );
      const fuel = t.powertrain ? FUELS[t.powertrain.toLowerCase()] : undefined;
      if (fuel) hit.trim.row.fuel = fuel;
      else if (t.powertrain)
        unmapped.push(
          `${name}, trim ${t.id}: the powertrain "${t.powertrain}" is not a fuel the Engine knows`,
        );
    }

    for (const p of from.prices.filter((x) => x.model_id === key && x.option_id === null)) {
      const hit = trims.get(p.trim_id);
      // A price both sources hold is one price.
      if (!hit?.car.prices.has(`${hit.trim.row.id}|${p.market_code}`)) {
        report.counts["trim prices"].found += 1;
      }
      if (!hit) {
        unmapped.push(
          `${name}, trim ${p.trim_id}: its ${p.market_code} price waits until the trim is matched`,
        );
      } else if (marketFits(from, name, hit.car, p.market_code)) {
        const at = `${hit.trim.row.id}|${p.market_code}`;
        hit.car.prices.set(at, {
          trim: hit.trim,
          market: p.market_code,
          ...hit.car.prices.get(at),
          showroom: p.amount,
        });
      }
    }

    for (const o of from.options.filter((x) => x.model_id === key)) {
      const label = `${name}, ${o.kind} ${o.id}`;
      const k = OPTION_KINDS.find(
        (x) => x.kind === (o.kind === "exterior_colour" ? "exterior_color" : "interior_color"),
      );
      if (o.kind === "package" || !k) {
        unmapped.push(`${label}: the crosswalk has no kind for a package, so it is not imported`);
        continue;
      }
      const hits = found.flatMap(({ car }) => {
        const mine = car.options.filter((x) => x.row.kind === k.kind);
        const option =
          mine.find((x) => looseKey(x.legacyKey) === looseKey(o.id)) ??
          mine.find((x) => looseKey(x.label) === looseKey(o.name));
        return option ? [{ car, option }] : [];
      });
      if (hits.length === 0) {
        unmapped.push(
          `${label} ("${o.name}"): the configurator offers no such ${k.legacy} on this car`,
        );
        continue;
      }
      for (const { car, option } of hits) {
        const at = `${car.label}, ${k.legacy} ${option.legacyKey}`;
        link(
          "showcase",
          k.legacy,
          o.id,
          { brand_id: car.brandId, model_id: car.modelId, vocabulary_id: option.row.vocabulary_id },
          label,
        );
        if (looseKey(option.label) !== looseKey(o.name)) {
          disagreements.push(
            `${at}, name: configurator "${option.label}", showroom "${o.name}". The configurator's is used`,
          );
        }
        const swatch = (o.swatch ?? "").replace(/\s/g, "").toLowerCase();
        if (swatch && swatch !== option.swatch) {
          disagreements.push(
            `${at}, swatch: configurator ${option.swatch || "none"}, showroom ${swatch}. The configurator's is used`,
          );
        }
        const mine = [...trims].filter(([, t]) => t.car === car);
        const rules = from.rules.filter(
          (r) =>
            r.model_id === key && r.option_id === o.id && mine.some(([id]) => id === r.trim_id),
        );
        for (const [id, t] of mine) {
          const there = rules.some((r) => r.trim_id === id);
          if (there !== option.trimIds.includes(t.trim.row.id)) {
            disagreements.push(
              `${at}, trim ${t.trim.legacyKey}: ${there ? "only the showroom" : "only the configurator"} offers it. The configurator's is used`,
            );
          }
        }
        const blocked = rules.filter((r) => !r.selectable);
        if (rules.length > 0 && blocked.length === rules.length) {
          option.row.selectable = false;
          const reasons = new Set(blocked.map((r) => r.reason?.trim() ?? ""));
          const [reason] = reasons;
          option.row.unavailable_reason_en =
            reasons.size === 1 && reason && reason.length <= 200 ? reason : null;
        } else if (blocked.length > 0) {
          unmapped.push(
            `${at}: it can be ordered on some trims only. The Engine holds one answer for the whole car, so it stays orderable`,
          );
        } else if (rules.length > 0) {
          option.row.selectable = true;
          option.row.unavailable_reason_en = null;
        }
        const prices = from.prices.filter(
          (p) =>
            p.model_id === key && p.option_id === o.id && mine.some(([id]) => id === p.trim_id),
        );
        for (const market of new Set(prices.map((p) => p.market_code))) {
          report.counts["option prices"].found += 1;
          const here = prices.filter((p) => p.market_code === market);
          const amounts = new Set(here.map((p) => p.amount));
          const [amount] = amounts;
          if (amount === undefined || amounts.size > 1 || here.length < rules.length) {
            unmapped.push(
              `${at}: its ${market} price differs from trim to trim. The Engine holds one price for the whole car`,
            );
          } else if (marketFits(from, at, car, market)) {
            optionPrices.set(`${option.row.id}|${market}`, { option, car, market, amount });
          }
        }
      }
    }
    const lost = from.prices.filter(
      (p) => p.model_id === key && p.option_id !== null && !trims.has(p.trim_id),
    ).length;
    report.counts["option prices"].found += lost;
    if (lost > 0)
      unmapped.push(`${name}: ${lost} option prices wait until their trims are matched`);
  }

  /** @param {NonNullable<Snapshot["showroom"]>} from @param {string} label @param {StagedCar} car @param {string} market */
  function marketFits(from, label, car, market) {
    const ours = currencies.get(`${car.brandId}|${market}`);
    const theirs = from.markets.find((m) => m.code === market)?.currency;
    if (ours !== undefined && ours === theirs) return true;
    needsOwner.push(
      ours === undefined
        ? `${label}: a price in ${market} (${theirs}), but the brand has no such market in the Engine. Add it under "markets"`
        : `${label}: a price in ${market} in ${theirs}, but the Engine's market uses ${ours}`,
    );
    return false;
  }

  // ----- write it all down -----
  for (const car of cars.values()) {
    if (!car.open) continue;
    put("models", "models", car.label, car.row, car.before, [
      "name_en",
      "name_ar",
      "order_index",
      "asset_base_path",
      "sale_status",
      "enhanced_url",
    ]);
    for (const t of car.trims) {
      const label = `${car.label}, trim ${t.legacyKey}`;
      if (
        t.before &&
        (t.before.publish_state !== "draft" ||
          t.row.id !== stableId("trim", car.brandKey, car.modelKey, t.legacyKey))
      ) {
        report.counts.trims.same += 1;
        kept.push(`${label}: made or published in the Engine, so it is linked and not changed`);
      } else {
        put("trims", "trims", label, t.row, t.before, [
          "name_en",
          "name_ar",
          "fuel",
          "order_index",
        ]);
      }
    }
    for (const k of OPTION_KINDS) {
      for (const o of car.options.filter((x) => x.row.kind === k.kind)) {
        const label = `${car.label}, ${k.legacy} ${o.legacyKey}`;
        const before = db.options.find((x) => x.id === o.row.id);
        if (
          before &&
          before.id !== stableId("option", car.brandKey, car.modelKey, k.kind, o.legacyKey)
        ) {
          report.counts[k.count].same += 1;
          kept.push(`${label}: made in the Engine, so it is linked and not changed`);
        } else {
          put("option_assignments", k.count, label, o.row, before, [
            "display_en",
            "display_ar",
            "swatch_hex",
            "swatch_hex_2",
            "all_trims",
            "trim_ids",
            "order_index",
            "selectable",
            "unavailable_reason_en",
          ]);
        }
      }
    }
    for (const p of car.prices.values()) {
      const label = `${car.label}, trim ${p.trim.legacyKey}, ${p.market}`;
      let amount = p.configurator ?? p.showroom;
      if (
        p.configurator !== undefined &&
        p.showroom !== undefined &&
        p.configurator !== p.showroom
      ) {
        const from = answers.priceFrom;
        amount = from ? p[from] : undefined;
        disagreements.push(
          `${label}, price: configurator ${p.configurator}, showroom ${p.showroom}. ${from ? `The ${from}'s is used` : "Neither is imported until you choose (priceFrom)"}`,
        );
      }
      if (amount === undefined) continue;
      const before = db.trimPrices.find(
        (x) => x.trim_id === p.trim.row.id && x.market_code === p.market,
      );
      const row = {
        id: before?.id ?? stableId("trim-price", p.trim.row.id, p.market),
        brand_id: car.brandId,
        trim_id: p.trim.row.id,
        market_code: p.market,
        price_amount: amount,
        on_request: false,
      };
      put("trim_prices", "trim prices", label, row, before, ["price_amount", "on_request"]);
    }
  }
  for (const { option, car, market, amount } of optionPrices.values()) {
    const before = db.optionPrices.find(
      (x) => x.option_assignment_id === option.row.id && x.market_code === market,
    );
    const row = {
      id: before?.id ?? stableId("option-price", option.row.id, market),
      brand_id: car.brandId,
      option_assignment_id: option.row.id,
      market_code: market,
      price_amount: amount,
      on_request: false,
    };
    put(
      "option_prices",
      "option prices",
      `${car.label}, ${option.legacyKey}, ${market}`,
      row,
      before,
      ["price_amount", "on_request"],
    );
  }

  const named = [...cars.values()]
    .filter((c) => c.open)
    .flatMap((c) => [
      ...c.trims.map((t) => [t.row.name_en, t.row.name_ar]),
      ...c.options.map((o) => [o.row.display_en, o.row.display_ar]),
    ]);
  const sameNames = named.filter(([en, ar]) => en === ar).length;
  if (sameNames > 0) {
    needsOwner.push(
      `${sameNames} of ${named.length} trim, colour and interior names are the same in Arabic as in English`,
    );
  }
  const halfReasons = [...cars.values()]
    .flatMap((c) => c.options)
    .filter((o) => o.row.unavailable_reason_en);
  if (halfReasons.length > 0) {
    needsOwner.push(`${halfReasons.length} "can't be ordered" reasons are in English only`);
  }
  if (inserts.brand_markets.length > 0) {
    notes.push(
      `${inserts.brand_markets.length} markets are added, not live. The public can't see them; staff will see them in the admin's market menu`,
    );
  }

  // ----- what is left over -----
  for (const l of db.legacyIds) {
    if (l.system !== "nmesis" || seen.has(legacyKey(l.system, l.kind, scopeOf(l), l.legacy_key)))
      continue;
    kept.push(
      `${l.kind} key ${l.legacy_key}: in the Engine, no longer offered in today's data. It is kept`,
    );
  }
  for (const f of files.strayConfigs)
    unmapped.push(`configs/${f}: a config file for a car that brands.json doesn't list`);
  for (const f of db.frameKeys ?? []) {
    const brandId = brandIds.get(f.brand);
    if (!brandId || !seen.has(legacyKey("nmesis", "model", brandId, f.model))) {
      unmapped.push(
        `frame key ${f.brand}/${f.model}: no car of that name in today's data. The key is not touched`,
      );
    }
  }
  if (files.allowedSites + files.blockedSites > 0) {
    unmapped.push(
      `${files.allowedSites} allowed and ${files.blockedSites} blocked websites: today's lists are for every brand at once, the Engine's are per brand. Not imported`,
    );
  }
  if (db.showroomStock)
    notes.push(
      `${db.showroomStock} stock rows in the showroom are demo numbers and are not imported (data.md 5.1)`,
    );

  return { inserts, updates, report };
}
