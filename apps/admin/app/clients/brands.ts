import type { StaffArea } from "../../lib/auth/roles";
import type { CarMap } from "../../lib/cars/car-map";
import { directoryOf, EVERYTHING, scopeOf, type CarSide } from "../../lib/cars/directory";
import { marketName } from "../../lib/shell/markets";
import { nameOf } from "../analytics/words";
import { whereHref } from "../distribution/query";
import { clientsCopy as copy } from "./copy";

// A client's brands against the Catalogue. A client holds the configurator's brand ids; the Catalogue
// says which market each is sold in, its name, and where its page is. Pure.

export interface ClientBrand {
  name: string;
  /** The Catalogue's page; null when the person can't open it or the brand isn't there. */
  href: string | null;
  /** The Catalogue's address value; null when the brand isn't there. */
  slug: string | null;
  /** The configurator's ids of it: two for a brand it holds once for each market. */
  keys: string[];
  /** Where its cars are sold. Empty: not known. */
  markets: string[];
  /** Its cars in the Catalogue; null when it isn't there. */
  cars: number | null;
}

const sidesOf = (map: CarMap): readonly CarSide[] => (map.state === "ok" ? map.sides : []);

export function brandsOf(ids: readonly string[], map: CarMap, linked: boolean): ClientBrand[] {
  const sides = sidesOf(map);
  const directory = directoryOf(sides, linked);
  const brands = new Map<string, ClientBrand>();
  for (const id of ids) {
    const mine = sides.filter((s) => s.brandKey === id);
    const known = mine.find((s) => s.brand)?.brand;
    const key = known?.slug ?? `id ${id}`;
    const brand = brands.get(key) ?? {
      name: known?.name ?? mine[0]?.brandName ?? nameOf(id, "brand"),
      href: directory.brandHref(id),
      slug: known?.slug ?? null,
      keys: [],
      markets: [],
      cars: null,
    };
    brand.keys.push(id);
    brand.markets = [...new Set([...brand.markets, ...mine.flatMap((s) => s.markets)])].sort();
    const held = sides.filter((s) => brand.keys.includes(s.brandKey));
    brand.cars = held.length > 0 ? new Set(held.map((s) => s.id)).size : null;
    brands.set(key, brand);
  }
  return [...brands.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
}

/** Each of the configurator's ids with a name of its own: two for one brand say which is which. */
export function brandNames(
  ids: readonly string[],
  map: CarMap,
  linked: boolean,
): Map<string, string> {
  const names = ids.map((id) => brandsOf([id], map, linked)[0]!.name);
  return new Map(
    ids.map((id, i) => {
      const name = names[i]!;
      return [id, names.filter((n) => n === name).length > 1 ? `${name} (${id})` : name];
    }),
  );
}

/** In the market when one of its brands is; a client whose market nobody knows is never left out. */
export function inMarket(brands: readonly ClientBrand[], market: string | null): boolean {
  if (market === null) return true;
  const known = brands.flatMap((b) => b.markets);
  return known.length === 0 || known.includes(market);
}

export interface UsageRow {
  brand_id: string;
  model_id: string;
  used: number;
}

/** Everyone who used these brands' cars in the market; null when that can't be told. */
export function usedBy(
  ids: readonly string[],
  map: CarMap,
  market: string | null,
  usage: readonly UsageRow[] | null,
): number | null {
  if (!usage || (market !== null && map.state !== "ok")) return null;
  const scope = scopeOf(sidesOf(map), { ...EVERYTHING, market, brands: new Set(ids) });
  return usage.reduce((n, r) => n + (scope.has(r.brand_id, r.model_id) ? r.used : 0), 0);
}

export interface UnlinkedBrand {
  key: string;
  name: string;
  href: string | null;
  markets: string[];
  cars: number;
  used: number | null;
}

/** The configurator's brands no client holds, one line for each market it is kept for; most used first. */
export function unlinkedBrands(
  held: ReadonlySet<string>,
  map: CarMap,
  {
    linked,
    market,
    usage,
  }: { linked: boolean; market: string | null; usage: readonly UsageRow[] | null },
): UnlinkedBrand[] {
  const free = [...new Set(sidesOf(map).map((s) => s.brandKey))].filter((key) => !held.has(key));
  return free
    .flatMap((key) => {
      const [brand] = brandsOf([key], map, linked);
      return brand && inMarket([brand], market)
        ? [
            {
              key,
              name: brand.name,
              href: brand.href,
              markets: brand.markets,
              cars: brand.cars ?? 0,
              used: usedBy([key], map, market, usage),
            },
          ]
        : [];
    })
    .sort((a, b) => (b.used ?? 0) - (a.used ?? 0) || a.name.localeCompare(b.name, "en"));
}

export const marketsWords = (markets: readonly string[]) => markets.map(marketName).join(" · ");

export interface GoLink {
  key: string;
  label: string;
  note: string;
  href: string;
}

/** Where else a client is: only areas this person can open. A brand's name is said when it has several. */
export function goTo(brands: readonly ClientBrand[], open: ReadonlySet<StaffArea>): GoLink[] {
  const c = copy.go;
  const links: GoLink[] = [];
  const add = (label: string, note: string, href: string) =>
    links.push({ key: `${label} ${href}`, label, note, href });
  if (open.has("catalogue")) for (const b of brands) if (b.href) add(c.cars, b.name, b.href);
  if (open.has("analytics"))
    for (const b of brands)
      for (const value of b.slug ? [b.slug] : b.keys)
        add(c.analytics, b.name, `/analytics?brand=${encodeURIComponent(value)}`);
  if (open.has("leads"))
    for (const b of brands)
      for (const value of b.slug ? [b.slug] : b.keys)
        add(c.leads, b.name, `/leads?brand=${encodeURIComponent(value)}`);
  if (open.has("distribution"))
    for (const b of brands) if (b.slug) add(c.websites, b.name, whereHref({ brand: b.slug }));
  if (open.has("changes")) add(c.changes, c.changesNote, "/changes?area=clients");
  return links;
}
