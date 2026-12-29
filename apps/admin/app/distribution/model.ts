import type { LiveSites } from "../../lib/live/read";
import { sideKey, type CarSide } from "../../lib/live/sides";
import type { SiteState } from "./query";

// Which websites show which cars, for the market in the top bar. The opens are by car, so they can be
// split by market. The website lists and the stopped tries are kept for every brand together, so they
// are only shown for all markets (page.tsx); a website's own state is true in any of them.

/** The recorded opens' two names that are not websites (UNKNOWN_HOST and OVERFLOW_HOST there). */
const NOT_NAMED = "direct / unknown";
const TOO_MANY = "other";

export interface OpensRow {
  brand_id: string;
  model_id: string;
  top_sites: Record<string, number>;
}

export interface Brand {
  slug: string;
  name: string;
}
export interface WebsiteRow {
  host: string;
  opens: number;
  /** Cars it shows; one sold in two markets counts once. */
  cars: number;
  brands: Brand[];
  /** null: the lists couldn't be read. */
  state: SiteState | null;
}
export interface CarRow extends CarSide {
  websites: { host: string; opens: number }[];
  opens: number;
}
export interface Where {
  websites: WebsiteRow[];
  cars: CarRow[];
  /** Opens with no website to count them for. */
  notNamed: number;
  tooMany: number;
}

/** A listed website covers its own subdomains, as today's server decides it (embedAllowlist.covers). */
const covers = (listed: string, host: string) => host === listed || host.endsWith(`.${listed}`);

export function stateOf(host: string, lists: LiveSites): SiteState {
  const on = (list: readonly string[]) => list.some((listed) => covers(listed, host));
  // Blocked wins over allowed there, so it does here.
  if (on(lists.blocked)) return "blocked";
  if (on(lists.ours)) return "ours";
  return on(lists.allowed.map((a) => a.host)) ? "allowed" : "new";
}

/** `rows` for cars outside `sides` are left out: another market's, or a car no longer in the Catalogue. */
export function buildWhere(
  sides: readonly CarSide[],
  rows: readonly OpensRow[],
  lists: LiveSites | null,
): Where {
  const bySide = new Map(rows.map((r) => [sideKey(r.brand_id, r.model_id), r.top_sites]));
  const websites = new Map<
    string,
    { opens: number; cars: Set<string>; brands: Map<string, Brand> }
  >();
  let notNamed = 0;
  let tooMany = 0;
  const cars = sides.map((side): CarRow => {
    const mine: CarRow["websites"] = [];
    for (const [host, opens] of Object.entries(bySide.get(side.key) ?? {})) {
      if (host === NOT_NAMED) notNamed += opens;
      else if (host === TOO_MANY) tooMany += opens;
      else {
        mine.push({ host, opens });
        const site = websites.get(host) ?? { opens: 0, cars: new Set(), brands: new Map() };
        site.opens += opens;
        site.cars.add(side.carId);
        site.brands.set(side.brand, { slug: side.brand, name: side.brandName });
        websites.set(host, site);
      }
    }
    mine.sort(mostOpened);
    return { ...side, websites: mine, opens: mine.reduce((n, w) => n + w.opens, 0) };
  });
  return {
    cars,
    notNamed,
    tooMany,
    websites: [...websites]
      .map(([host, site]) => ({
        host,
        opens: site.opens,
        cars: site.cars.size,
        brands: [...site.brands.values()].sort((a, b) => a.name.localeCompare(b.name, "en")),
        state: lists && stateOf(host, lists),
      }))
      .sort(mostOpened),
  };
}

const mostOpened = (a: { host: string; opens: number }, b: { host: string; opens: number }) =>
  b.opens - a.opens || a.host.localeCompare(b.host, "en");

export interface ListedRow {
  host: string;
  state: SiteState;
  /** When it was allowed; not recorded for a blocked one. */
  since: string | null;
  tries: number;
  lastTry: string | null;
}

/** Every website on a list, and every one that was turned away, the newest try first. */
export function buildLists(lists: LiveSites): ListedRow[] {
  const rows = new Map<string, ListedRow>();
  const add = (host: string, more: Partial<ListedRow>) =>
    rows.set(host, {
      host,
      state: stateOf(host, lists),
      since: null,
      tries: 0,
      lastTry: null,
      ...rows.get(host),
      ...more,
    });
  for (const { host, since } of lists.allowed) add(host, { since });
  for (const host of lists.blocked) add(host, {});
  for (const t of lists.attempts) if (t.host) add(t.host, { tries: t.count, lastTry: t.lastAt });
  return [...rows.values()].sort(
    (a, b) =>
      (b.lastTry ?? "").localeCompare(a.lastTry ?? "") || a.host.localeCompare(b.host, "en"),
  );
}
