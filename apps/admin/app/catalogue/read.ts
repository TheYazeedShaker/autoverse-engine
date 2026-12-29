import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../../lib/auth/config";
import type { Logger } from "../../lib/log";

// The Cars pages' two reads (20261231100000_catalogue_reads.sql), as the signed-in person, each with a
// deadline and no retry. The database checks the role. The types are packages/engine-core's CatalogueCars and CatalogueCar.
//
// Logs carry an outcome, a code and a count: never a car.

const text = z.string();
const maybe = z.string().nullable();
const number = z.number().nullable();
const publishState = z.enum(["draft", "ready", "published"]);
const https = z
  .string()
  .regex(/^https:\/\//)
  .nullable()
  .catch(null);

const Car = z.object({
  id: text,
  name_en: text,
  name_ar: text,
  brand_slug: text,
  brand_name: text,
  year: number,
  badge_label: maybe,
  body_type: maybe,
  fuel: maybe,
  order_index: z.number(),
  publish_state: publishState,
  sale_status: z.enum(["on_sale", "coming_soon"]),
});

const PriceFrom = z.object({ market_code: text, currency: text, amount: z.number() });
export type PriceFrom = z.output<typeof PriceFrom>;

const ListedCar = Car.extend({
  trims: z.number(),
  prices_from: z.array(PriceFrom),
});
export type ListedCar = z.output<typeof ListedCar>;

export const CarsAnswer = z.object({ cars: z.array(ListedCar) });
export type CarsAnswer = z.output<typeof CarsAnswer>;

const Price = z.object({ market_code: text, amount: number, on_request: z.boolean() });
export type Price = z.output<typeof Price>;

const stats = {
  seats: number,
  accel_0_100_s: number,
  power_hp: number,
  top_speed_kph: number,
  torque_nm: number,
};
export type Stats = { [K in keyof typeof stats]: number | null };

const Trim = z.object({
  id: text,
  name_en: text,
  name_ar: text,
  publish_state: publishState,
  fuel: maybe,
  drive: maybe,
  ...stats,
  prices: z.array(Price),
});
export type Trim = z.output<typeof Trim>;

export const OPTION_KINDS = [
  "exterior_color",
  "interior_color",
  "wheel",
  "interior_theme",
  "package",
] as const;

const hex = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/)
  .nullable();
const Option = z.object({
  id: text,
  kind: z.enum(OPTION_KINDS),
  name_en: text,
  name_ar: text,
  swatch_hex: hex,
  swatch_hex_2: hex,
  all_trims: z.boolean(),
  trim_ids: z.array(text),
  selectable: z.boolean(),
  unavailable_reason_en: maybe,
  prices: z.array(Price),
});
export type Option = z.output<typeof Option>;

const SpecTab = z.object({
  id: text,
  title_en: text,
  groups: z.array(
    z.object({
      id: text,
      title_en: text,
      note_en: maybe,
      rows: z.array(
        z.object({
          id: text,
          key_en: text,
          key_ar: text,
          value_en: maybe,
          value_ar: maybe,
          trim_values: z.record(text, z.object({ en: text, ar: text })).nullable(),
        }),
      ),
    }),
  ),
});
export type SpecTab = z.output<typeof SpecTab>;

const Picture = z.object({
  id: text,
  kind: z.enum(["render", "image"]),
  view_key: maybe,
  width: number,
  height: number,
  trim_id: maybe,
  published: z.boolean(),
});
export type Picture = z.output<typeof Picture>;

export const CarAnswer = Car.extend({
  ...stats,
  fuel_category: maybe,
  drive: maybe,
  transmission: maybe,
  efficiency_label_en: maybe,
  efficiency_value: maybe,
  enhanced_url: https,
  asset_base_path: maybe,
  markets: z.array(z.object({ market_code: text, currency: text })),
  trims: z.array(Trim),
  options: z.array(Option),
  specs: z.array(SpecTab),
  pictures: z.array(Picture),
  settings: z
    .object({ version: z.number(), saved_at: text, document: z.record(text, z.unknown()) })
    .nullable(),
});
export type CarAnswer = z.output<typeof CarAnswer>;

/** A car as today's configurator has it, a row for each market side, the main one first. */
const CarLinks = z.array(
  z.object({ model_id: text, market_code: maybe, brand_name: text, model_name: text }),
);
export type CarLink = z.output<typeof CarLinks>[number];

const count = z.number().int().nonnegative();
const lines = z.array(text);
export const ImportAnswer = z
  .object({
    id: z.guid(),
    status: z.enum(["checking", "ready", "empty", "failed", "replaced", "imported"]),
    reason: maybe,
    requested_at: text,
    requested_by: maybe,
    checked_at: maybe,
    source_commit: maybe,
    plan_name: maybe,
    report: z
      .object({
        counts: z.record(
          text,
          z.object({ found: count, added: count, changed: count, same: count }),
        ),
        needsOwner: lines,
        disagreements: lines,
        unmapped: lines,
        changes: lines,
        kept: lines,
        notes: lines,
      })
      .nullable(),
    approved_at: maybe,
    approved_by: maybe,
    last_imported_at: maybe,
  })
  .nullable();
export type ImportAnswer = z.output<typeof ImportAnswer>;

/** missing: the database doesn't have the function yet. not_found: no such car. */
export type ReadFailure = { kind: "missing" | "refused" | "failed" | "not_found" };
export type Read<T> = { kind: "ok"; data: T } | ReadFailure;

const FAILURES: Record<string, ReadFailure["kind"]> = {
  PGRST202: "missing",
  "42501": "refused",
  PT404: "not_found",
};

function settle<T>(
  read: string,
  schema: z.ZodType<T>,
  answer: { data: unknown; error: { code?: string } | null },
  log: Logger,
): Read<T> {
  if (answer.error) {
    const kind = FAILURES[answer.error.code ?? ""] ?? "failed";
    log(kind === "failed" ? "error" : "warn", "catalogue_read_failed", {
      read,
      reason: kind,
      code: answer.error.code || "none",
    });
    return { kind };
  }
  const parsed = schema.safeParse(answer.data);
  if (parsed.success) return { kind: "ok", data: parsed.data };
  log("error", "catalogue_read_failed", { read, reason: "shape" });
  return { kind: "failed" };
}

function threw(read: string, err: unknown, log: Logger): ReadFailure {
  const reason = err instanceof Error ? err.name : "unknown";
  log("error", "catalogue_read_failed", { read, reason });
  return { kind: "failed" };
}

export async function readCars(supabase: SupabaseClient, log: Logger): Promise<Read<CarsAnswer>> {
  try {
    const answer = await supabase
      .rpc("admin_catalogue_cars")
      .retry(false)
      .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
    const read = settle("cars", CarsAnswer, answer, log);
    if (read.kind === "ok") log("info", "catalogue_read", { cars: read.data.cars.length });
    return read;
  } catch (err) {
    return threw("cars", err, log);
  }
}

export async function readCar(
  supabase: SupabaseClient,
  id: string,
  log: Logger,
): Promise<Read<CarAnswer>> {
  try {
    const answer = await supabase
      .rpc("admin_catalogue_car", { p_model_id: id })
      .retry(false)
      .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
    return settle("car", CarAnswer, answer, log);
  } catch (err) {
    return threw("car", err, log);
  }
}

/** Where the cars are in today's configurator: all of them, or one. Without an answer, no links. */
export async function readLinks(
  supabase: SupabaseClient,
  id: string | null,
  log: Logger,
): Promise<CarLink[]> {
  try {
    const answer = await supabase
      .rpc("admin_catalogue_links", id ? { p_model_id: id } : {})
      .retry(false)
      .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
    const read = settle("links", CarLinks, answer, log);
    return read.kind === "ok" ? read.data : [];
  } catch (err) {
    threw("links", err, log);
    return [];
  }
}

/** The newest check of today's cars; null when there has been none. Owners only. */
export async function readImport(
  supabase: SupabaseClient,
  log: Logger,
): Promise<Read<ImportAnswer>> {
  try {
    const answer = await supabase
      .rpc("admin_catalogue_import")
      .retry(false)
      .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
    return settle("import", ImportAnswer, answer, log);
  } catch (err) {
    return threw("import", err, log);
  }
}
