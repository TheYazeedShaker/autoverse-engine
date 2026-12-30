import { describe, expect, it } from "vitest";
import sql from "../../../supabase/migrations/20261231360000_car_settings_versions.sql?raw";
import type { CarSettingsReadFunctions, CarSettingsVersion } from "./database.car-settings.types";
import {
  CAR_SETTINGS_MAX_BYTES,
  CAR_SETTINGS_WRITE_RPCS,
  type CarSettingsSections,
  type DatabaseFunctions,
} from "./database.types";

type All = CarSettingsReadFunctions &
  Pick<DatabaseFunctions, (typeof CAR_SETTINGS_WRITE_RPCS)[number]>;
// `satisfies` keeps this list and the Args in step; the tests fail when the SQL differs.
const PARAMS = {
  admin_car_settings_versions: ["p_brand_key", "p_model_key", "p_version"],
  admin_save_car_settings: [
    "p_brand_key",
    "p_model_key",
    "p_expected_version",
    "p_based_on",
    "p_sections",
    "p_live_sections",
    "p_trace_id",
  ],
  admin_mark_car_settings_live: [
    "p_brand_key",
    "p_model_key",
    "p_version",
    "p_fingerprint",
    "p_trace_id",
  ],
} as const satisfies { [K in keyof All]: readonly (keyof All[K]["Args"])[] };
const VERSION: Record<keyof CarSettingsVersion, true> = {
  version: true,
  source: true,
  created_at: true,
  created_by: true,
  live_at: true,
  live_fingerprint: true,
};
const SECTIONS: Record<keyof CarSettingsSections, "object" | "array" | "string"> = {
  ui: "object",
  defaults: "object",
  dayNight: "object",
  interactionBase: "object",
  lightings: "array",
  interactions: "array",
  defaults_lighting: "string",
};
const body = (name: string) => {
  const start = sql.indexOf(`create or replace function ${name}(`);
  return sql.slice(start, sql.indexOf("$fn$;", start));
};

describe("the versions of a car's settings", () => {
  it("name each function's parameters in order", () => {
    for (const [name, params] of Object.entries(PARAMS)) {
      const list = body(`public.${name}`).split("(")[1]?.split(")")[0] ?? "";
      expect(
        list.split(",").map((p) => p.trim().split(" ")[0]),
        name,
      ).toEqual([...params]);
    }
  });

  it("name every field of a version, and nothing more", () => {
    const given = body("public.admin_car_settings_versions").split("'versions'")[1] ?? "";
    const fields = [...given.matchAll(/'(\w+)', (?:v\.|app_auth\.)/g)].map((m) => m[1]);
    expect(fields.sort()).toEqual(Object.keys(VERSION).sort());
  });

  it("name the seven sections with their kinds, and the size limit", () => {
    const check = body("app_auth.car_settings_sections_ok");
    const kinds = [...check.matchAll(/when '(\w+)' then '(\w+)'/g)].map((m) => [m[1], m[2]]);
    expect(Object.fromEntries(kinds)).toEqual(SECTIONS);
    expect(check).toContain(`<= ${CAR_SETTINGS_MAX_BYTES}`);
  });
});
