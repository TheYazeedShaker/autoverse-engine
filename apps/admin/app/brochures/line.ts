import type { BrochurePart } from "../../lib/brochures/parts";
import type { PictureCar } from "../../lib/car-pictures/queue";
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
  /** The parts the database misses; none doesn't mean ready to publish: the current admin checks the rest. */
  lacks: BrochurePart[];
  /** The counts behind it. */
  detail: string;
  /** null: it isn't live, or nobody could say. */
  visits: number | null;
  visitsHref: string | null;
  openHref: string | null;
  /** Its own page here; null while that is switched off, or for one without an address. */
  pageHref: string | null;
  edit: { label: string; href: string } | null;
  /** Who used its configurator in the last 30 days; null: not known. */
  used: number | null;
  /** Its small picture's address, or null for the drawn car, and the car in each market, this one first. */
  picture: string | null;
  cars: PictureCar[];
}

export const inFilter = (line: Line, filter: Filter | "") =>
  filter === "" || (filter === "work" ? line.work : line.state === filter);
