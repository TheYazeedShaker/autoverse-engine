import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AUTH_TIMEOUT_MS } from "../../../lib/auth/config";
import type { Logger } from "../../../lib/log";
import type { CarKeys } from "./live";
import { same, type Sections } from "./rules";

// What was saved for a car here, version by version (20261231360000_car_settings_versions.sql), read with the
// person's own sign-in.

const tree = z.record(z.string(), z.json()).nullable();
const list = z.array(z.json()).nullable();
const Versions = z.object({
  versions: z.array(
    z.object({
      version: z.number().int().positive(),
      source: z.enum(["admin", "found"]),
      created_at: z.string(),
      created_by: z.string().nullable(),
      live_at: z.string().nullable(),
      live_fingerprint: z.string().nullable(),
    }),
  ),
  sections: z
    .object({
      ui: tree,
      defaults: tree,
      lightings: list,
      defaults_lighting: z.string().nullable(),
      dayNight: tree,
      interactionBase: tree,
      interactions: list,
    })
    .nullable(),
});
export type SavedVersion = z.output<typeof Versions>["versions"][number];
export interface Saved {
  versions: SavedVersion[];
  /** Those of the version asked for. */
  sections: Sections | null;
}

/** null: they can't be read. */
export async function readVersions(
  supabase: SupabaseClient,
  { brandKey, modelKey }: CarKeys,
  version: number | null,
  log: Logger,
): Promise<Saved | null> {
  const { data, error, status } = await supabase
    .rpc("admin_car_settings_versions", {
      p_brand_key: brandKey,
      p_model_key: modelKey,
      p_version: version,
    })
    .retry(false)
    .abortSignal(AbortSignal.timeout(AUTH_TIMEOUT_MS));
  const read = error ? null : Versions.safeParse(data);
  if (read?.success) return read.data;
  log("warn", "car_settings_versions_unread", { status, reason: error ? error.code : "shape" });
  return null;
}

export interface History {
  versions: SavedVersion[];
  /** The version that is what the live file says; null when none is. */
  current: number | null;
  /** The newest, when it was saved here and isn't live. */
  pending: number | null;
}

/** The versions, with which one is live and whether the newest still waits. null: they can't be read. */
export async function readHistory(
  supabase: SupabaseClient,
  car: CarKeys,
  live: { fingerprint: string; sections: Sections },
  log: Logger,
): Promise<History | null> {
  const read = await readVersions(supabase, car, null, log);
  if (!read) return null;
  const [newest] = read.versions;
  // The newest of those that went live as this very file: putting one back can make the same file again.
  const byFile = read.versions.find((v) => v.live_fingerprint === live.fingerprint)?.version;
  const current = byFile ?? null;
  if (!newest || newest.live_at) return { versions: read.versions, current, pending: null };
  // It can be live without being marked so: the answer to the save, or to the mark, was lost.
  const whole = await readVersions(supabase, car, newest.version, log);
  return whole?.sections && same(whole.sections, live.sections)
    ? { versions: read.versions, current: newest.version, pending: null }
    : { versions: read.versions, current, pending: newest.version };
}
