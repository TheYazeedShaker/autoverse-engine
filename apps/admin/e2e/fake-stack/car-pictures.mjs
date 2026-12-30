// The cars' small pictures (A12): Supabase Storage's private bucket as the admin uses it, with the
// bucket's own rule (20261231150000_car_pictures.sql: who reads the Catalogue sees, who changes it saves, a
// WebP file named after a car), and the configurator server's one-frame address.
import sharp from "sharp";
import { FIGURE_CARS, LINKS } from "./catalogue.mjs";
import { LIVE_SECRET as SERVER_SECRET } from "./live-facts.mjs";

export { SERVER_SECRET };

const CARS = [...FIGURE_CARS, ...LINKS];
const BUCKET = "/storage/v1/object/car-pictures/";
const LIST = "/storage/v1/object/list/car-pictures";
const FRAME = "/api/internal/car-frame";

export const isPictureCall = (path) => path.startsWith(BUCKET) || path === LIST || path === FRAME;

async function raw(req) {
  const parts = [];
  for await (const part of req) parts.push(part);
  return Buffer.concat(parts);
}

let frame;
/** A made-up first view: a scene with a block where the car would be. */
const firstView = () =>
  (frame ??= sharp({ create: { width: 1920, height: 1080, channels: 3, background: "#8b9aa3" } })
    .composite([
      {
        input: { create: { width: 1100, height: 420, channels: 3, background: "#9c2f2f" } },
        left: 410,
        top: 420,
      },
    ])
    .avif({ quality: 50, effort: 0 })
    .toBuffer());

/** A small plain picture, and one so noisy that it hardly packs: for the tests of making one. */
export const smallPng = () =>
  sharp({ create: { width: 300, height: 200, channels: 3, background: "#123456" } })
    .png()
    .toBuffer();
export function noisyPng() {
  const [width, height] = [1280, 720];
  let seed = 1;
  const noise = Buffer.from(
    Array.from({ length: width * height * 3 }, () => (seed = (seed * 48271) % 2147483647) % 256),
  );
  return sharp(noise, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
}

/** `may(access)`: whether the caller may read ("r") or change ("w") the Catalogue. */
export async function answerPictures({ req, path, state, may }) {
  const json = (status, value) => ({
    status,
    type: "application/json",
    body: JSON.stringify(value),
  });
  const refused = json(400, { statusCode: "403", error: "Unauthorized", message: "refused" });
  const missing = json(400, { statusCode: "404", error: "not_found", message: "not found" });
  if (path === FRAME) {
    if (req.headers.authorization !== `Bearer ${SERVER_SECRET}`)
      return json(401, { error: "unauthorised" });
    const { brand, model } = JSON.parse((await raw(req)).toString() || "{}");
    if (state.carFrames === "busy") return json(429, { error: "busy" });
    if (state.carFrames === "down") return json(502, { error: "unreadable" });
    if (state.carFrames === "broken")
      return { status: 200, type: "image/avif", body: Buffer.from("not a picture") };
    if (!CARS.some((c) => c.brand_key === brand && c.model_key === model))
      return json(404, { error: "no_car" });
    if (model === "m2") return json(404, { error: "no_frame" });
    return { status: 200, type: "image/avif", body: await firstView() };
  }
  if (path === LIST) {
    const all = [...state.pictures].map(([name, { at }]) => ({ name, id: name, updated_at: at }));
    return json(200, may("r") ? all : []);
  }
  const name = decodeURIComponent(path.slice(BUCKET.length));
  if (req.method === "GET") {
    const kept = may("r") && state.pictures.get(name);
    return kept ? { status: 200, type: "image/webp", body: kept.bytes } : missing;
  }
  const bytes = await raw(req);
  const real = CARS.some((c) => `${c.brand_key}.${c.model_key}.webp` === name);
  if (!may("w") || !real || req.headers["content-type"] !== "image/webp") return refused;
  if (state.pictures.has(name) && req.headers["x-upsert"] !== "true") return refused;
  // A clock that always moves on, so a picture made again always has a new time.
  const at = new Date(Date.now() + state.pictures.size + (state.picturesMade += 1)).toISOString();
  state.pictures.set(name, { bytes, at });
  return json(200, { Id: name, Key: `car-pictures/${name}` });
}
