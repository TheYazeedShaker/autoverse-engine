// @ts-check
// Reads and checks what goes in: the configurator's data files, and the owner's answers file.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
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

/** @param {string} path @returns {unknown} */
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

/** @param {z.ZodError} error */
const firstProblem = (error) => {
  const issue = error.issues[0];
  return issue ? `${issue.path.join(".")}: ${issue.message}` : "not the expected shape";
};

/** @param {string} path */
function countOf(path) {
  if (!existsSync(path)) return 0;
  const list = readJson(path);
  return Array.isArray(list) ? list.length : 0;
}

/**
 * The data folder: brands.json and configs/<brand>/<model>.json. A broken brands.json stops the
 * run; one broken car is reported and left out.
 * @param {string} dir
 * @returns {Files}
 */
export function readFiles(dir) {
  const parsed = Brands.safeParse(readJson(join(dir, "brands.json")));
  if (!parsed.success) throw new Error(`brands.json: ${firstProblem(parsed.error)}`);
  const known = new Set();
  const brands = parsed.data.brands.map((b) => ({
    id: b.id,
    name: b.name,
    models: b.models.map((m) => {
      known.add(`${b.id}/${m.id}.json`);
      const base = { id: m.id, name: m.name, carBaseUrl: m.carBaseUrl };
      const path = join(dir, "configs", b.id, `${m.id}.json`);
      if (!existsSync(path)) return { ...base, car: null, problem: "it has no config file" };
      /** @type {unknown} */
      let raw;
      try {
        raw = readJson(path);
      } catch {
        return { ...base, car: null, problem: "its config file is not valid JSON" };
      }
      const car = CarConfig.safeParse(raw);
      return car.success
        ? { ...base, car: car.data }
        : { ...base, car: null, problem: `its config file: ${firstProblem(car.error)}` };
    }),
  }));
  const configs = join(dir, "configs");
  const strayConfigs = existsSync(configs)
    ? readdirSync(configs, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .flatMap((d) => readdirSync(join(configs, d.name)).map((f) => `${d.name}/${f}`))
        .filter((f) => f.endsWith(".json") && !/-(registry|[a-z]+-manifest)\.json$/.test(f))
        .filter((f) => !known.has(f))
        .sort()
    : [];
  return {
    brands,
    strayConfigs,
    allowedSites: countOf(join(dir, "allowed-sites.json")),
    blockedSites: countOf(join(dir, "blocked-sites.json")),
  };
}

/** @param {string | undefined} path @returns {AnswersFile} */
export function readAnswers(path) {
  const parsed = Answers.safeParse(path ? readJson(path) : {});
  if (!parsed.success) throw new Error(`the answers file: ${firstProblem(parsed.error)}`);
  return parsed.data;
}
