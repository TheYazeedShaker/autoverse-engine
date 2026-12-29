import "server-only";
import sharp from "sharp";
import { configuratorOrigin } from "../../app/catalogue/configurator";
import type { MakeResult } from "./names";

// One small picture of a car, from the first view its configurator opens with. The configurator server
// answers with that one frame, opened if the car is protected, so no key and no address of a frame ever
// comes here (its docs/new-admin.md). Asked only when a person asks, once, with no retry.

export interface FrameSource {
  origin: string;
  secret: string;
}

/** Null until both settings are there. ADMIN_SERVER_HOST is only for the tests' own machine. */
export function frameSource(env: NodeJS.ProcessEnv = process.env): FrameSource | null {
  const secret = env.ADMIN_SERVER_SECRET?.trim() ?? "";
  const local = /^http:\/\/127\.0\.0\.1:\d+$/.test(env.ADMIN_SERVER_HOST ?? "");
  const origin = local ? env.ADMIN_SERVER_HOST : configuratorOrigin(env.ADMIN_CONFIGURATOR_URL);
  return secret.length >= 24 && origin ? { origin, secret } : null;
}

const TIMEOUT_MS = 20_000;
/** What the configurator server sends at most, and what a picture may weigh in the bucket. */
const MOST_IN = 15 * 1024 * 1024;
const MOST_OUT = 200 * 1024;
const WIDTH = 640;
const MOST_PIXELS = 40_000_000;

type Frame = { frame: Buffer } | { result: Exclude<MakeResult, "made">; reason: string };

export async function fetchFrame(
  source: FrameSource,
  brand: string,
  model: string,
): Promise<Frame> {
  const failed = (reason: string): Frame => ({ result: "failed", reason });
  try {
    const response = await fetch(`${source.origin}/api/internal/car-frame`, {
      method: "POST",
      headers: { authorization: `Bearer ${source.secret}`, "content-type": "application/json" },
      body: JSON.stringify({ brand, model }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const reason = `http_${response.status}`;
    if (response.status === 404) return { result: "none", reason };
    if (response.status === 429) return { result: "busy", reason };
    if (response.status === 401 || response.status === 503)
      return { result: "not_connected", reason };
    if (!response.ok) return failed(reason);
    if (!/^image\/(avif|png|webp)$/.test(response.headers.get("content-type") ?? ""))
      return failed("not_a_picture");
    if (Number(response.headers.get("content-length") ?? 0) > MOST_IN) return failed("too_large");
    const frame = Buffer.from(await response.arrayBuffer());
    return frame.length > 0 && frame.length <= MOST_IN ? { frame } : failed("size");
  } catch (err) {
    return failed(err instanceof Error ? err.name : "unknown");
  }
}

/** 640 wide at most, never enlarged, with nothing the file said about itself. */
export async function toPicture(frame: Buffer): Promise<Buffer | null> {
  for (const quality of [78, 60, 40]) {
    const picture = await sharp(frame, { limitInputPixels: MOST_PIXELS })
      .rotate()
      .resize({ width: WIDTH, withoutEnlargement: true })
      .webp({ quality })
      .timeout({ seconds: 15 })
      .toBuffer();
    if (picture.length <= MOST_OUT) return picture;
  }
  return null;
}
