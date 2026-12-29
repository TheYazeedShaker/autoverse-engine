import { isPlatformRole, ROLE_LABELS } from "../../lib/auth/roles";
import type { Change } from "../../lib/overview/sections";
import { clip } from "../../lib/overview/words";
import { changesCopy as copy } from "./copy";

// What a change did to each value, in words: "Role: Sales → Operations". Only what the database
// recorded and gave this person: an amount they may not see arrives blank on both sides, so it isn't
// here, and a value the log never keeps (a name, an email) is only named as changed.

/** Said by the sentence itself ("Deleted", "Restored"), or an id nobody reads. */
const SKIPPED = /^(_changed|deleted_at|deleted_by|id|.*_id)$/;
const NAMES: Record<string, string> = { platform_role: "Role" };
const MAX_VALUE = 60;

function label(key: string): string {
  const words = NAMES[key] ?? key.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function word(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return copy.nothing;
  if (typeof value === "boolean") return value ? copy.yes : copy.no;
  if (typeof value === "object") return copy.updated;
  if ((key === "role" || key === "platform_role") && isPlatformRole(value))
    return ROLE_LABELS[value];
  const text = String(value);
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
        typeof was !== "object" || typeof is !== "object" || was === null || is === null;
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
