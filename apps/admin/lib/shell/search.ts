import { menuEntries, type MenuPage } from "../areas";
import type { StaffArea } from "../auth/roles";

// The top bar's search: a list to jump from, not a report. The pages the person has in their menu, and the
// brands and cars of the Catalogue when they can open it. Pure.

export interface Place {
  key: string;
  label: string;
  note: string;
  href: string;
}

export const RESULTS = 8;

/** The menu's own pages, in its order. One shown inside another page is found through that page. */
export const pagePlaces = (
  areas: readonly StaffArea[],
  pages: readonly MenuPage[],
  note: string,
): Place[] =>
  menuEntries(areas, pages).map((e) => ({
    key: `page ${e.id}`,
    label: e.label,
    note,
    href: e.path,
  }));

/** Lower case, no accents, and one space for whatever stands between two words. */
const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const tight = (text: string) => text.replaceAll(" ", "");

/** The smaller the closer; null when it doesn't match. */
function distance(label: string, asked: string): number | null {
  if (label.startsWith(asked)) return 0;
  if (` ${label}`.includes(` ${asked}`)) return 1;
  // "sealion06" finds "Sealion 06", and the other way round.
  if (tight(label).includes(tight(asked))) return 2;
  return asked.split(" ").every((word) => label.includes(word)) ? 3 : null;
}

/** The closest first. Nothing typed: the pages, to choose from. */
export function findPlaces(
  pages: readonly Place[],
  others: readonly Place[],
  typed: string,
): Place[] {
  const asked = plain(typed);
  if (!asked) return typed.trim() ? [] : [...pages];
  return [...pages, ...others]
    .flatMap((place) => {
      const label = plain(place.label);
      const far = distance(label, asked);
      return far === null ? [] : [{ place, far, length: label.length }];
    })
    .sort(
      (a, b) =>
        a.far - b.far ||
        a.length - b.length ||
        a.place.label.localeCompare(b.place.label, "en", { numeric: true }),
    )
    .slice(0, RESULTS)
    .map((f) => f.place);
}
