import { analyticsCopy } from "./copy";
import { nameOf } from "./words";

export interface Choice {
  name: string;
  count: number;
  /** Percent of all of them, one decimal. */
  share: number;
}

/** What was chosen, most first. Two ids that read the same ("Pearl_White", "pearl-white") are one; no id is "not named". */
export function choicesOf(maps: readonly Readonly<Record<string, number>>[]): Choice[] {
  const all = new Map<string, { name: string; count: number }>();
  for (const [id, n] of maps.flatMap((m) => Object.entries(m))) {
    if (n <= 0) continue;
    const name = nameOf(id, "model") || analyticsCopy.choices.notNamed;
    const key = name.toLocaleLowerCase("en");
    all.set(key, { name: all.get(key)?.name ?? name, count: (all.get(key)?.count ?? 0) + n });
  }
  const total = [...all.values()].reduce((n, r) => n + r.count, 0);
  return [...all.values()]
    .map((r) => ({ ...r, share: Math.round((1000 * r.count) / total) / 10 }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "en"));
}
