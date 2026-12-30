import { z } from "zod";
import { requireStaff } from "../../../../lib/auth/guard";
import { requestLogger, serverClient } from "../../../../lib/auth/server";
import { fetchFrame, toPicture } from "../../../../lib/car-pictures/make";
import { liveConfig } from "../../../../lib/live/read";
import { MOST_FRAME, pictureName, type MakeResult } from "../../../../lib/car-pictures/names";
import { savePicture } from "../../../../lib/car-pictures/store";
import { turnLook } from "../../../../lib/car-pictures/turn";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../../lib/flags";
import { STAFF_ROUTES } from "../../../../lib/routes";

// Makes one picture of a car, because somebody who may change the Catalogue has a page open that lists it
// without one (lib/car-pictures/queue.ts). One picture a request. The log says how it went and how long it took, never which car.

/** The configurator server has 20 seconds; making and saving take a few more. */
export const maxDuration = 60;

const pinned = z.string().min(1).max(64).nullable();
const Asked = z.object({
  brand: z.string(),
  model: z.string(),
  /** One picture of the turn its interaction buttons sit on, instead of its first view. */
  turn: z
    .object({ frame: z.number().int().min(1).max(MOST_FRAME), colour: pinned, trim: pinned })
    .optional(),
});

export async function POST(request: Request) {
  await requireStaff(STAFF_ROUTES.cataloguePictureMake);
  const answer = (result: MakeResult, status = 200) =>
    Response.json({ result }, { status, headers: { "Cache-Control": "private, no-store" } });
  // Only the admin's own pages: another site's form or script has another origin.
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).host !== request.headers.get("host")) return answer("failed", 403);
  if (!(await isFlagEnabled(FLAGS.adminCarPictures, ADMIN_DISTINCT_ID)))
    return answer("not_connected", 404);

  const asked = Asked.safeParse(await request.json().catch(() => null));
  if (!asked.success) return answer("failed", 400);
  const { brand, model, turn } = asked.data;
  const name = pictureName(brand, model, turn && { look: turnLook(turn), frame: turn.frame });
  if (!name) return answer("failed", 400);

  const log = await requestLogger();
  const started = Date.now();
  const done = (result: MakeResult, reason?: string) => {
    log(result === "failed" ? "error" : "info", "car_picture_asked", {
      result,
      of: turn ? "turn" : "first_view",
      ...(reason ? { reason } : {}),
      ms: Date.now() - started,
    });
    return answer(result);
  };
  const source = liveConfig();
  if (!source) return done("not_connected", "settings");

  const got = await fetchFrame(source, brand, model, turn);
  if ("result" in got) return done(got.result, got.reason);
  let picture: Buffer | null;
  try {
    picture = await toPicture(got.frame);
  } catch {
    // The picture's own words could say where it came from, so only that it failed is kept.
    return done("failed", "unreadable");
  }
  if (!picture) return done("failed", "too_large");
  const refused = await savePicture(await serverClient(), name, picture);
  return refused ? done("failed", refused) : done("made");
}
