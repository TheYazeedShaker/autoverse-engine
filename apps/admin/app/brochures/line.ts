import type { Filter } from "./query";

// One line of the page, as the browser gets it. model.ts makes them.

export interface Line {
  key: string;
  name: string;
  carHref: string | null;
  brand: string;
  brandName: string;
  brandHref: string | null;
  market: string | null;
  marketName: string;
  state: Filter;
  /** Live from the site's own files. */
  earlier: boolean;
  /** Somebody has started one that isn't live yet, a new version of a live one included. */
  work: boolean;
  changed: boolean;
  missing: string;
  /** The counts behind it. */
  detail: string;
  /** null: it isn't live, or nobody could say. */
  visits: number | null;
  visitsHref: string | null;
  openHref: string | null;
  edit: { label: string; href: string } | null;
}

export const inFilter = (line: Line, filter: Filter | "") =>
  filter === "" || (filter === "work" ? line.work : line.state === filter);
