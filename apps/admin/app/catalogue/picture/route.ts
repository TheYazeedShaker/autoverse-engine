import type { NextRequest } from "next/server";
import { requireStaff } from "../../../lib/auth/guard";
import { requestLogger, serverClient } from "../../../lib/auth/server";
import { readPicture } from "../../../lib/car-pictures/store";
import { ADMIN_DISTINCT_ID, FLAGS, isFlagEnabled } from "../../../lib/flags";
import { STAFF_ROUTES } from "../../../lib/routes";

// One car's small picture, or one of its turn, for the <img> of the Catalogue's pages: after the staff check, from the
// private bucket, with the person's own token. The person's own browser may keep it for an hour; nothing
// between it and here may.

const NONE = { status: 404, headers: { "Cache-Control": "private, no-store" } };

export async function GET(request: NextRequest) {
  await requireStaff(STAFF_ROUTES.cataloguePicture);
  if (!(await isFlagEnabled(FLAGS.adminCarPictures, ADMIN_DISTINCT_ID)))
    return new Response(null, NONE);
  const { searchParams } = request.nextUrl;
  const look = searchParams.get("look");
  const picture = await readPicture(
    await serverClient(),
    searchParams.get("brand") ?? "",
    searchParams.get("model") ?? "",
    look === null ? undefined : { look, frame: Number(searchParams.get("frame")) },
  );
  if (!picture) {
    (await requestLogger())("warn", "car_picture_missing");
    return new Response(null, NONE);
  }
  return new Response(picture, {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(picture.byteLength),
      "Cache-Control": "private, max-age=3600",
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
