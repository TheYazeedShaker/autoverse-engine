import { isPlatformRole, ROLE_LABELS } from "../../lib/auth/roles";
import type { Change } from "../../lib/overview/sections";
import { marketName } from "../../lib/shell/markets";
import { clip } from "../../lib/overview/words";
import { changesCopy as copy } from "./copy";

// What a change did to each value, in words: "Role: Sales → Operations". Only what the database
// recorded and gave this person: an amount they may not see arrives blank on both sides, so it isn't
// here, and a value the log never keeps (a name, an email) is only named as changed.

/** Said by the sentence itself ("Deleted", "Restored"), or an id nobody reads. */
const SKIPPED =
  /^(_changed|deleted_at|deleted_by|id|.*_id|.*_by|created_at|updated_at|added_at|source_commit)$/;
const NAMES: Record<string, string> = {
  platform_role: "Role",
  brand_role: "Role at the brand",
  publish_state: "State",
  order_index: "Place in the order",
  market_code: "Market",
  is_main: "Main market",
  all_trims: "On every trim",
  trim_ids: "Trims",
  selectable: "Can be chosen",
  swatch_hex: "Colour",
  swatch_hex_2: "Second colour",
  asset_ref: "Picture",
  slug: "Name in the address",
  access: "Access",
};
/** Stored codes that have a word of their own. */
const WORDS: Record<string, Record<string, string>> = {
  access: { r: "View", rw: "Change", none: "No access" },
  kind: {
    exterior_color: "Exterior colour",
    interior_color: "Interior",
    wheel: "Wheel",
    interior_theme: "Interior theme",
    package: "Package",
  },
};
/** Places, not words: only that they changed is worth saying. */
const UNSAID = /^(asset_ref)$/;
const DAY = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Africa/Cairo" });
const MAX_VALUE = 60;

function label(key: string): string {
  const words = NAMES[key] ?? key.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function word(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return copy.nothing;
  if (typeof value === "boolean") return value ? copy.yes : copy.no;
  if (typeof value === "object" || UNSAID.test(key)) return copy.updated;
  if ((key === "role" || key === "platform_role") && isPlatformRole(value))
    return ROLE_LABELS[value];
  const text = String(value);
  const known = WORDS[key]?.[text];
  if (known) return known;
  if ((key === "market_code" || key === "market") && /^[a-z]{2}$/i.test(text))
    return marketName(text.toUpperCase());
  if (key === "order_index" && typeof value === "number") return String(value + 1);
  if (/^\d{4}-\d{2}-\d{2}(T|$)/.test(text) && !Number.isNaN(Date.parse(text)))
    return DAY.format(new Date(text));
  // A stored word ("on_sale") reads as words; anything else is shown as it is.
  return clip(/^[a-z]+(_[a-z]+)+$/.test(text) ? text.replaceAll("_", " ") : text, MAX_VALUE);
}

export function details({ before, after }: Pick<Change, "before" | "after">): string[] {
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])];
  const lines = keys.flatMap((key) => {
    const [was, is] = [before?.[key] ?? null, after?.[key] ?? null];
    if (SKIPPED.test(key) || JSON.stringify(was) === JSON.stringify(is)) return [];
    if (before && after) {
      const plain =
        !UNSAID.test(key) &&
        (typeof was !== "object" || typeof is !== "object" || was === null || is === null);
      return [`${label(key)}: ${plain ? `${word(key, was)} → ` : ""}${word(key, is)}`];
    }
    return [`${label(key)}: ${word(key, before ? was : is)}`];
  });
  const hidden = after?._changed ?? before?._changed;
  const others = Array.isArray(hidden)
    ? hidden.filter((k): k is string => typeof k === "string").map((k) => k.replaceAll("_", " "))
    : [];
  return others.length > 0 && before && after
    ? [...lines, copy.alsoChanged(others.join(", "))]
    : lines;
}
