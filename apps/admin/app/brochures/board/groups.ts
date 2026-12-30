import type { BrochurePart } from "../../../lib/brochures/parts";
import { BROCHURE_PARTS } from "../../../lib/brochures/parts";
import { inFilter, type Line } from "../line";
import type { Filter } from "../query";
import { boardCopy as copy } from "./copy";

// The page's groups, from the same lines and by the same rule (inFilter) as every count. Pure.

/** At most this many cars to start next: a suggestion; the whole list is by brand. */
export const NEXT = 4;

export interface Chosen {
  state: Filter | "";
  brand: string;
  search: string;
}

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ");

/** The lines the brand and the search leave in: what every group and count is made of. */
export function linesIn(lines: readonly Line[], { brand, search }: Omit<Chosen, "state">): Line[] {
  const words = plain(search).split(" ").filter(Boolean);
  return lines.filter((l) => {
    const text = plain(`${l.brandName} ${l.name} ${l.marketName}`);
    return (!brand || l.brand === brand) && words.every((w) => text.includes(w));
  });
}

/** Started and not live yet, the closest to ready first. */
export const toFinish = (lines: readonly Line[]) =>
  lines
    .filter((l) => inFilter(l, "work"))
    .map((l, i) => ({ l, i }))
    .sort((a, b) => a.l.lacks.length - b.l.lacks.length || a.i - b.i)
    .map(({ l }) => l);

/** The most used cars without a brochure (the lines' own order), one line a car. */
export function startNext(lines: readonly Line[]): Line[] {
  const seen = new Set<string>();
  return lines
    .filter((l) => {
      const car = l.carHref ?? `${l.brand} ${l.name}`;
      if (l.state !== "none" || seen.has(car)) return false;
      seen.add(car);
      return true;
    })
    .slice(0, NEXT);
}

export interface BrandGroup {
  slug: string;
  name: string;
  lines: Line[];
  published: number;
  work: number;
  down: number;
  none: number;
}

/** A line's own state, once: a new version of a live one is counted as published. */
export function byBrand(lines: readonly Line[]): BrandGroup[] {
  const groups = new Map<string, BrandGroup>();
  for (const l of lines) {
    const group = groups.get(l.brand) ?? {
      slug: l.brand,
      name: l.brandName,
      lines: [],
      published: 0,
      work: 0,
      down: 0,
      none: 0,
    };
    group.lines.push(l);
    group[l.state] += 1;
    groups.set(l.brand, group);
  }
  // The most done first, then the most used (the first line is the brand's most used), then by name.
  const use = (g: BrandGroup) => Math.max(...g.lines.map((l) => l.used ?? 0));
  return [...groups.values()].sort(
    (a, b) =>
      b.published + b.work - (a.published + a.work) ||
      use(b) - use(a) ||
      a.name.localeCompare(b.name, "en"),
  );
}

/** What is left to do, in words. Nothing missing is "ready to check", never "ready to publish". */
export function leftWords(lacks: readonly BrochurePart[]): string {
  const [first, ...more] = BROCHURE_PARTS.filter((p) => lacks.includes(p)).map(
    (p) => copy.parts[p],
  );
  if (!first) return copy.ready;
  if (more.length === 0) return copy.only(first, first.endsWith("s"));
  const last = more.pop();
  return copy.missing(`${[first, ...more].join(", ")} and ${last}`);
}
