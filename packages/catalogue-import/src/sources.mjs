// @ts-check
// Checks what goes in: the configurator's data files, and the owner's answers file. It is given their
// text, so the job worker (a download) and the command line (a folder) read them the same way.
import { z } from "zod";
import { isSlug } from "./ids.mjs";

const Slug = z.string().max(80).refine(isSlug, "not a valid Engine slug");
const Text = z.string().trim().min(1).max(200);
const Hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
const Swatch = z.union([Hex, z.array(Hex).min(1).max(2)]).nullish();

const Option = z.looseObject({
  id: z.string().min(1).max(200),
  label: Text,
  labelAr: z.string().trim().nullish(),
  hex: Swatch,
  available: z.boolean().nullish(),
});

export const CarConfig = z.looseObject({
  /** showPrice false: visitors never see the prices in the file. */
  ui: z.looseObject({ showPrice: z.boolean().nullish() }).nullish(),
  colors: z.array(Option).nullish(),
  interiors: z.array(Option).nullish(),
  grades: z
    .array(
      z.looseObject({
        id: z.string().min(1).max(200),
        label: Text,
        labelAr: z.string().trim().nullish(),
        price: z.union([z.string(), z.number()]).nullish(),
        colorIds: z.array(z.string()).nullish(),
        interiorIds: z.array(z.string()).nullish(),
      }),
    )
    .nullish(),
});

const Brands = z.looseObject({
  brands: z.array(
    z.looseObject({
      id: Slug,
      name: Text,
      models: z.array(
        z.looseObject({ id: Slug, name: Text, carBaseUrl: z.string().max(1024).nullish() }),
      ),
    }),
  ),
});

export const Answers = z.strictObject({
  /** Which price to keep where the two sources disagree. Without it, neither is written. */
  priceFrom: z.enum(["configurator", "showroom"]).optional(),
  brands: z
    .record(
      Slug,
      z.strictObject({
        /** This brand is that one in another market: one brand in the Engine. */
        partOf: Slug.optional(),
        /** The market the configurator's prices are for. Its files don't say. */
        configuratorMarket: z.string().optional(),
        markets: z
          .array(
            z.strictObject({
              code: z.string().regex(/^[A-Z]{2}$/),
              currency: z.string().regex(/^[A-Z]{3}$/),
              locale: z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/),
              rtl: z.boolean().default(false),
            }),
          )
          .default([]),
        models: z
          .record(
            Slug,
            z.strictObject({
              nameAr: Text.optional(),
              /** The showroom's id for this car, when it isn't the same word. */
              showroomModel: z.string().optional(),
              /** The showroom's trim id -> the configurator's trim id. */
              showroomTrims: z.record(z.string(), z.string()).default({}),
            }),
          )
          .default({}),
      }),
    )
    .default({}),
});

/**
 * @typedef {z.infer<typeof CarConfig>} Car
 * @typedef {z.infer<typeof Answers>} AnswersFile
 * @typedef {{ id: string, name: string, models: Array<{ id: string, name: string, carBaseUrl?: string | null, car: Car | null, problem?: string }> }} SourceBrand
 * @typedef {{ brands: SourceBrand[], strayConfigs: string[], allowedSites: number, blockedSites: number }} Files
 */

/** @param {z.ZodError} error */
const firstProblem = (error) => {
  const issue = error.issues[0];
  return issue ? `${issue.path.join(".")}: ${issue.message}` : "not the expected shape";
};

/** How many are in a list file; 0 when there is none. @param {string | undefined} text */
function countOf(text) {
  /** @type {unknown} */
  const list = text === undefined ? [] : JSON.parse(text);
  return Array.isArray(list) ? list.length : 0;
}

/**
 * Today's files, by their path in the data folder: brands.json and configs/<brand>/<model>.json. A
 * broken brands.json stops the run; one broken car is reported and left out.
 * @param {ReadonlyMap<string, string>} texts
 * @returns {Files}
 */
export function parseFiles(texts) {
  const index = texts.get("brands.json");
  if (index === undefined) throw new SourceError("there is no brands.json");
  const parsed = Brands.safeParse(parseJson(index, "brands.json"));
  if (!parsed.success) throw new SourceError(`brands.json: ${firstProblem(parsed.error)}`);
  const known = new Set();
  const brands = parsed.data.brands.map((b) => ({
    id: b.id,
    name: b.name,
    models: b.models.map((m) => {
      known.add(`${b.id}/${m.id}.json`);
      const base = { id: m.id, name: m.name, carBaseUrl: m.carBaseUrl };
      const text = texts.get(`configs/${b.id}/${m.id}.json`);
      if (text === undefined) return { ...base, car: null, problem: "it has no config file" };
      /** @type {unknown} */
      let raw;
      try {
        raw = JSON.parse(text);
      } catch {
        return { ...base, car: null, problem: "its config file is not valid JSON" };
      }
      const car = CarConfig.safeParse(raw);
      return car.success
        ? { ...base, car: car.data }
        : { ...base, car: null, problem: `its config file: ${firstProblem(car.error)}` };
    }),
  }));
  const strayConfigs = [...texts.keys()]
    .flatMap((path) => /^configs\/([^/]+\/[^/]+\.json)$/.exec(path)?.[1] ?? [])
    .filter((f) => !/-(registry|[a-z]+-manifest)\.json$/.test(f) && !known.has(f))
    .sort();
  return {
    brands,
    strayConfigs,
    allowedSites: countOf(texts.get("allowed-sites.json")),
    blockedSites: countOf(texts.get("blocked-sites.json")),
  };
}

/** @param {string | undefined} text @returns {AnswersFile} */
export function parseAnswers(text) {
  const parsed = Answers.safeParse(text === undefined ? {} : parseJson(text, "the answers file"));
  if (!parsed.success) throw new SourceError(`the answers file: ${firstProblem(parsed.error)}`);
  return parsed.data;
}

/** The files themselves are wrong: trying again won't help. */
export class SourceError extends Error {}

/** @param {string} text @param {string} name @returns {unknown} */
function parseJson(text, name) {
  try {
    return JSON.parse(text);
  } catch {
    throw new SourceError(`${name} is not valid JSON`);
  }
}
