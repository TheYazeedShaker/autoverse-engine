import "server-only";
import sharp from "sharp";
import type { LiveConfig } from "../live/read";
import type { MakeResult } from "./names";
import type { TurnBase } from "./turn";

// One small picture of a car, from the first view its configurator opens with, or from one picture of the
// turn its interaction buttons sit on. The configurator server
// answers with that one frame, opened if the car is protected, so no key and no address of a frame ever
// comes here (its docs/new-admin.md). Asked once for a car without a picture (queue.ts), with no retry.

const TIMEOUT_MS = 20_000;
/** What the configurator server sends at most, and what a picture may weigh in the bucket. */
const MOST_IN = 15 * 1024 * 1024;
const MOST_OUT = 200 * 1024;
const WIDTH = 640;
const MOST_PIXELS = 40_000_000;

type Frame = { frame: Buffer } | { result: Exclude<MakeResult, "made">; reason: string };

/** The code of a refusal; null for an answer that isn't one of the configurator server's own. */
async function codeOf(response: Response): Promise<string | null> {
  const said: unknown = await response.json().catch(() => null);
  return typeof said === "object" && said && "error" in said && typeof said.error === "string"
    ? said.error
    : null;
}

export async function fetchFrame(
  source: LiveConfig,
  brand: string,
  model: string,
  turn?: TurnBase & { frame: number },
): Promise<Frame> {
  const failed = (reason: string): Frame => ({ result: "failed", reason });
  try {
    const response = await fetch(
      `${source.origin}/api/internal/${turn ? "turn-frame" : "car-frame"}`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${source.secret}`, "content-type": "application/json" },
        body: JSON.stringify({ brand, model, ...turn }),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    const reason = `http_${response.status}`;
    if (turn && (response.status === 404 || response.status === 405)) {
      // A server that doesn't know the address yet says nothing about the car.
      const known = /^no_(car|frame)$/.test((await codeOf(response)) ?? "");
      return { result: known ? "none" : "not_connected", reason };
    }
    if (response.status === 404) return { result: "none", reason };
    if (turn && response.status === 409) return { result: "changed", reason };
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
