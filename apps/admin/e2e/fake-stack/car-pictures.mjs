// The cars' small pictures and the pictures of their turn (A12): Supabase Storage's private bucket as the admin uses it, with the
// bucket's own rule (20261231150000_car_pictures.sql and 20261231350000_turn_pictures.sql: who reads the Catalogue sees, who changes it saves, a
// WebP file named after a car), and the configurator server's one-frame addresses.
import sharp from "sharp";
import { FIGURE_CARS, LINKS, turnBaseOf } from "./catalogue.mjs";
import { LIVE_SECRET as SERVER_SECRET } from "./live-facts.mjs";

export { SERVER_SECRET };

const CARS = [...FIGURE_CARS, ...LINKS];
const BUCKET = "/storage/v1/object/car-pictures/";
const LIST = "/storage/v1/object/list/car-pictures";
const FRAME = "/api/internal/car-frame";
const TURN = "/api/internal/turn-frame";
/** How many pictures a made-up car's turn has. */
const TURN_FRAMES = 81;

export const isPictureCall = (path) =>
  path.startsWith(BUCKET) || path === LIST || path === FRAME || path === TURN;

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

/** A made-up picture of the turn: the block moves with the number, so two are never alike. */
const turned = (n) =>
  sharp({ create: { width: 1920, height: 1080, channels: 3, background: "#8b9aa3" } })
    .composite([
      {
        input: { create: { width: 900, height: 420, channels: 3, background: "#d9d6cd" } },
        left: 300 + n * 6,
        top: 420,
      },
    ])
    .avif({ quality: 50, effort: 0 })
    .toBuffer();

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
  if (path === FRAME || path === TURN) {
    if (req.headers.authorization !== `Bearer ${SERVER_SECRET}`)
      return json(401, { error: "unauthorised" });
    // As today's server answers an address it hasn't got yet.
    if (path === TURN && state.carFrames === "older") return json(404, { message: "Not here" });
    const { brand, model, frame, colour, trim } = JSON.parse((await raw(req)).toString() || "{}");
    if (state.carFrames === "busy") return json(429, { error: "busy" });
    if (state.carFrames === "down") return json(502, { error: "unreadable" });
    if (state.carFrames === "broken")
      return { status: 200, type: "image/avif", body: Buffer.from("not a picture") };
    if (!CARS.some((c) => c.brand_key === brand && c.model_key === model))
      return json(404, { error: "no_car" });
    if (path === TURN) {
      const base = turnBaseOf(brand, model);
      if (colour !== base.colour || trim !== base.trim || state.carFrames === "changed")
        return json(409, { error: "changed" });
      return frame > TURN_FRAMES || state.carFrames === "none"
        ? json(404, { error: "no_frame" })
        : { status: 200, type: "image/avif", body: await turned(frame) };
    }
    if (model === "m2") return json(404, { error: "no_frame" });
    return { status: 200, type: "image/avif", body: await firstView() };
  }
  if (path === LIST) {
    // One folder, as Storage lists it: its files, and a folder in it as a row with no id and no time.
    const { prefix = "", search = "" } = JSON.parse((await raw(req)).toString() || "{}");
    const folder = prefix ? `${prefix.replace(/\/$/, "")}/` : "";
    const rows = new Map();
    for (const [name, { at }] of state.pictures) {
      if (!name.startsWith(folder + search)) continue;
      const [first, ...deeper] = name.slice(folder.length).split("/");
      rows.set(
        first,
        deeper.length
          ? { name: first, id: null, updated_at: null }
          : { name: first, id: name, updated_at: at },
      );
    }
    return json(200, may("r") ? [...rows.values()] : []);
  }
  const name = decodeURIComponent(path.slice(BUCKET.length));
  if (req.method === "GET") {
    const kept = may("r") && state.pictures.get(name);
    return kept ? { status: 200, type: "image/webp", body: kept.bytes } : missing;
  }
  const bytes = await raw(req);
  const real = CARS.some(({ brand_key, model_key }) => {
    const car = `${brand_key}.${model_key}.`;
    return (
      name === `${car}webp` ||
      (name.startsWith(`turn/${car}`) &&
        /^[0-9a-f]{8}\.[1-9][0-9]{0,2}\.webp$/.test(name.slice(`turn/${car}`.length)))
    );
  });
  if (!may("w") || !real || req.headers["content-type"] !== "image/webp") return refused;
  if (state.pictures.has(name) && req.headers["x-upsert"] !== "true") return refused;
  // A clock that always moves on, so a picture made again always has a new time.
  const at = new Date(Date.now() + state.pictures.size + (state.picturesMade += 1)).toISOString();
  state.pictures.set(name, { bytes, at });
  return json(200, { Id: name, Key: `car-pictures/${name}` });
}
