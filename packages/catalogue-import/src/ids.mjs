// @ts-check
import { createHash } from "node:crypto";

/** The Engine's slug (D25), and the vocabulary registry's id (at most 63 characters). */
const SLUG = /^[a-z0-9][a-z0-9-]*$/;

/** @param {string} value */
export const isSlug = (value) => SLUG.test(value);

/**
 * The same key always gives the same uuid, so a second run finds its own rows, and the plan the
 * owner read is byte for byte the plan that is applied.
 * @param {...string} key
 */
export function stableId(...key) {
  const h = createHash("sha256")
    .update(JSON.stringify(["autoverse-catalogue-import", 1, ...key]))
    .digest("hex");
  const variant = ((parseInt(h[16] ?? "0", 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** A legacy id as an Engine slug: "Pearl_White" is "pearl-white". Empty when nothing is left. @param {string} value */
export function toSlug(value) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** For comparing two systems' spellings only, never stored: "Black_&_Grey" and "black-and-gray" match. @param {string} value */
export function looseKey(value) {
  return toSlug(value)
    .split("-")
    .filter((w) => w !== "and")
    .map((w) => (w === "gray" ? "grey" : w))
    .join("-");
}

/** JSON with sorted keys, to compare a document with the one jsonb gave back. @param {unknown} value @returns {string} */
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}
