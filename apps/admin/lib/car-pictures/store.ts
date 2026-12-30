import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Logger } from "../log";
import { pictureName, type TurnFrame } from "./names";

// The private bucket the cars' small pictures are kept in (20261231150000_car_pictures.sql), read and
// written with the signed-in person's own token: the bucket's policies decide, and there is no other key.

export const BUCKET = "car-pictures";
/** The Storage API's own most for one list. */
const MOST = 1000;

/** The pictures there are, by file name, each with a value that changes when it is made again. */
export type Pictures = ReadonlyMap<string, string>;

/** null when the bucket can't be read: every car is then drawn, and none is called missing. */
export async function listPictures(
  supabase: SupabaseClient,
  log: Logger,
): Promise<Pictures | null> {
  const { data, error } = await supabase.storage.from(BUCKET).list("", { limit: MOST });
  if (error) {
    log("warn", "car_pictures_unlisted", { reason: error.name });
    return null;
  }
  return new Map(
    data.flatMap(({ name, updated_at }) => {
      const at = Date.parse(updated_at ?? "");
      return Number.isNaN(at) ? [] : [[name, at.toString(36)]];
    }),
  );
}

export async function readPicture(
  supabase: SupabaseClient,
  brandKey: string,
  modelKey: string,
  turn?: TurnFrame,
): Promise<ArrayBuffer | null> {
  const name = pictureName(brandKey, modelKey, turn);
  if (!name) return null;
  const { data } = await supabase.storage.from(BUCKET).download(name);
  return data ? data.arrayBuffer() : null;
}

/** Null when it is saved, else why not. */
export async function savePicture(
  supabase: SupabaseClient,
  name: string,
  picture: Buffer,
): Promise<string | null> {
  const { error } = await supabase.storage.from(BUCKET).upload(name, picture, {
    contentType: "image/webp",
    upsert: true,
  });
  return error ? error.name : null;
}
