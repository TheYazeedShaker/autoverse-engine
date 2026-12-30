// A picture's file and address. The configurator's own two ids name a car's market side; nothing else does.

const KEY = /^[A-Za-z0-9_-]{1,64}$/;

/** One picture of the turn a car's interaction buttons sit on. */
export interface TurnFrame {
  /** Eight hex characters for the colour and trim it turns in (turn.ts). */
  look: string;
  /** The picture's number, counting from 1, as a button's position names it. */
  frame: number;
}
export const TURN_FOLDER = "turn";
export const MOST_FRAME = 999;
const LOOK = /^[0-9a-f]{8}$/;

/**
 * "<brand key>.<model key>.webp", or for a picture of its turn
 * "turn/<brand key>.<model key>.<look>.<number>.webp"; null for what the bucket's rule wouldn't take either.
 */
export function pictureName(brandKey: string, modelKey: string, turn?: TurnFrame): string | null {
  if (!KEY.test(brandKey) || !KEY.test(modelKey)) return null;
  if (!turn) return `${brandKey}.${modelKey}.webp`;
  const { look, frame } = turn;
  return LOOK.test(look) && Number.isInteger(frame) && frame >= 1 && frame <= MOST_FRAME
    ? `${TURN_FOLDER}/${brandKey}.${modelKey}.${look}.${frame}.webp`
    : null;
}

/** Where the admin serves it, or null for a car without one. `pictures` is listPictures' answer. */
export function pictureUrl(
  pictures: ReadonlyMap<string, string>,
  brandKey: string,
  modelKey: string,
  turn?: TurnFrame,
): string | null {
  const name = pictureName(brandKey, modelKey, turn);
  const version = name && pictures.get(name);
  // A picture made again has a new address, so a browser never shows the old one for it.
  return version
    ? `/catalogue/picture?${new URLSearchParams({
        brand: brandKey,
        model: modelKey,
        ...(turn ? { look: turn.look, frame: String(turn.frame) } : {}),
        v: version,
      })}`
    : null;
}

/**
 * What making one answers. none: the configurator has no such picture of this car. changed: its car turns in
 * another colour or trim by now than our copy of its settings says.
 */
export const MAKE_RESULTS = ["made", "none", "changed", "busy", "not_connected", "failed"] as const;
export type MakeResult = (typeof MAKE_RESULTS)[number];
