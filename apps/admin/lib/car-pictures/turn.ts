import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requestLogger, serverClient } from "../auth/server";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../flags";
import type { Logger } from "../log";
import { pictureName, pictureUrl, TURN_FOLDER } from "./names";
import { BUCKET } from "./store";

// The pictures of the turn a car's interaction buttons sit on. The configurator draws a button over the car
// turning in one colour, and each end of the button's way names a picture of that turn: those are the ones
// kept here, each made once.

/** The colour and trim the car turns in, as its settings pin them; null for none. */
export interface TurnBase {
  colour: string | null;
  trim: string | null;
}

/** Another colour or trim is another file, so an old picture is never shown for a new choice. */
export const turnLook = ({ colour, trim }: TurnBase) =>
  createHash("sha256")
    .update(JSON.stringify([colour, trim]))
    .digest("hex")
    .slice(0, 8);

/** The Storage API's own most for one list. */
const MOST = 1000;

/** The pictures of one car's turn there are, by number; null when the bucket can't be read. */
export async function listTurn(
  supabase: SupabaseClient,
  car: { brandKey: string; modelKey: string; look: string },
  frames: readonly number[],
  log: Logger,
): Promise<Record<number, string> | null> {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .list(TURN_FOLDER, { limit: MOST, search: `${car.brandKey}.${car.modelKey}.${car.look}.` });
  if (error) {
    log("warn", "car_pictures_unlisted", { reason: error.name });
    return null;
  }
  const versions = new Map(
    data.map(({ name, updated_at }) => [
      `${TURN_FOLDER}/${name}`,
      Date.parse(updated_at ?? "").toString(36),
    ]),
  );
  return Object.fromEntries(
    frames.flatMap((frame) => {
      const url = pictureUrl(versions, car.brandKey, car.modelKey, { look: car.look, frame });
      return url ? [[frame, url]] : [];
    }),
  );
}

/** What the page is told, after it is sent: it never waits for the pictures. */
export type TurnPictures =
  { kind: "ok"; look: string; urls: Record<number, string> } | { kind: "off" | "failed" };

/** It never rejects. */
export async function loadTurn(
  car: { brandKey: string; modelKey: string } & TurnBase,
  frames: readonly number[],
): Promise<TurnPictures> {
  try {
    if (!(await isFlagEnabled(FLAGS.adminCarPictures, ADMIN_DISTINCT_ID))) return { kind: "off" };
    const look = turnLook(car);
    if (!pictureName(car.brandKey, car.modelKey)) return { kind: "failed" };
    const [supabase, log] = [await serverClient(), await requestLogger()];
    const urls = await listTurn(supabase, { ...car, look }, frames, log);
    return urls ? { kind: "ok", look, urls } : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}
