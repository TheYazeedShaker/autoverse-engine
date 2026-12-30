// A picture's file and address. The configurator's own two ids name a car's market side; nothing else does.

const KEY = /^[A-Za-z0-9_-]{1,64}$/;

/** "<brand key>.<model key>.webp"; null for ids the bucket's rule wouldn't take either. */
export function pictureName(brandKey: string, modelKey: string): string | null {
  return KEY.test(brandKey) && KEY.test(modelKey) ? `${brandKey}.${modelKey}.webp` : null;
}

/** Where the admin serves it, or null for a car without one. `pictures` is listPictures' answer. */
export function pictureUrl(
  pictures: ReadonlyMap<string, string>,
  brandKey: string,
  modelKey: string,
): string | null {
  const name = pictureName(brandKey, modelKey);
  const version = name && pictures.get(name);
  // A picture made again has a new address, so a browser never shows the old one for it.
  return version
    ? `/catalogue/picture?${new URLSearchParams({ brand: brandKey, model: modelKey, v: version })}`
    : null;
}

/** What making one answers. none: the configurator has no first view for this car. */
export const MAKE_RESULTS = ["made", "none", "busy", "not_connected", "failed"] as const;
export type MakeResult = (typeof MAKE_RESULTS)[number];
