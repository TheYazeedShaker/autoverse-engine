import type { CarSide, Directory } from "../../../lib/cars/directory";
import { marketName } from "../../../lib/shell/markets";
import { brandName } from "../web/figures";

// Whose page an event is from, and in which market, for the brochures and the showroom. Read from what the
// page sent (posthog.ts puts it in a tag: "<brand as sent> <market as sent> <page type>"), and matched with
// the Catalogue's and the brochures' own ids. What the page didn't say stays unsaid: a plain brand's market is
// not guessed from where the Catalogue sells it, since the same id can be another market's configurator. Pure.

/** The address's value for "not recorded", and for every market where the top bar has one. */
export const NOT_SAID = "none";
export const EVERY_MARKET = "all";

/** A brochure's own brand id in its address ("/brands/<id>/…"), with its market and car. */
export interface BrochureId {
  id: string;
  market: string | null;
  /** The Catalogue's car; null when it matches none. */
  car: string | null;
  published: boolean;
}

export interface Owner {
  brand: { value: string; name: string } | null;
  market: string | null;
}

/** The two- and three-letter names people write for a market that aren't its code. */
const SHORT: Readonly<Record<string, string>> = { UAE: "AE", KSA: "SA", UK: "GB" };
const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
const only = <T>(values: readonly T[]) => (new Set(values).size === 1 ? values[0] : undefined);

export function ownersOf(
  sides: readonly CarSide[],
  directory: Directory,
  brochures: readonly BrochureId[],
) {
  const markets = new Set([
    ...sides.flatMap((s) => s.markets),
    ...brochures.flatMap((b) => b.market ?? []),
  ]);
  const known = (side: CarSide) => ({
    value: directory.brandParam(side.brandKey),
    name: side.brand?.name ?? side.brandName,
  });
  const brandCalled = (id: string) => {
    const mine = sides.filter((s) =>
      [s.brand?.slug, s.brand?.name, s.brandKey, s.brandName].some(
        (n) => n && plain(n) === plain(id),
      ),
    );
    return only(mine.map((s) => known(s).value)) === undefined ? null : known(mine[0]!);
  };
  /** "<brand>-<market>" in two, when the end is a market. */
  const split = (id: string): [string, string | null] => {
    const [, brand, end] = /^(.+)[-_]([a-z]{2,3})$/.exec(id) ?? [];
    const code = end && (SHORT[end.toUpperCase()] ?? end.toUpperCase());
    return brand && code && (markets.has(code) || end!.toUpperCase() in SHORT)
      ? [brand, code]
      : [id, null];
  };

  return (tag: string): Owner => {
    const [sent = "", market = "", type = ""] = tag.split(" ");
    // A showroom's front page names its one brand in its type: "<brand>_showcase".
    const id = sent || (/^(.+)_showcase$/.exec(type)?.[1] ?? "");
    const said = SHORT[market] ?? (/^[A-Z]{2}$/.test(market) ? market : null);
    if (!id) return { brand: null, market: said };
    const own = brochures.filter((b) => b.id === id);
    const [base, end] = split(id);
    const cars = own.flatMap((b) => sides.find((s) => s.id === b.car) ?? []);
    const theirs = only(cars.map((s) => known(s).value));
    return {
      brand: (theirs !== undefined ? known(cars[0]!) : null) ??
        brandCalled(id) ??
        brandCalled(base) ?? { value: base, name: brandName(base) },
      market: said ?? only(own.map((b) => b.market)) ?? end,
    };
  };
}

export interface Tagged {
  tag: string;
  visits: number;
}
export interface Choice {
  value: string;
  label: string;
}

/** What can be chosen: brands and markets with visits or a published page, and what is chosen already. */
export function choicesOf(
  tags: readonly Tagged[],
  published: readonly BrochureId[],
  ownerOf: (tag: string) => Owner,
  chosen: { brand: string | null; market: string | null },
  words: { brand: string; market: string },
): { brands: Choice[]; markets: Choice[] } {
  const owners = [
    ...tags.filter((t) => t.visits > 0).map((t) => ownerOf(t.tag)),
    ...published.filter((b) => b.published).map((b) => ownerOf(`${b.id} ${b.market ?? ""} `)),
  ];
  const list = (all: Map<string, string>, notSaid: string) => [
    ...[...all]
      .filter(([value]) => value !== NOT_SAID)
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "en")),
    ...(all.has(NOT_SAID) ? [{ value: NOT_SAID, label: notSaid }] : []),
  ];
  const brands = new Map(owners.map(({ brand }) => [brand?.value ?? NOT_SAID, brand?.name ?? ""]));
  const markets = new Map(
    owners.map(({ market }) => [market ?? NOT_SAID, market ? marketName(market) : ""]),
  );
  if (chosen.brand && !brands.has(chosen.brand)) brands.set(chosen.brand, brandName(chosen.brand));
  if (chosen.market && !markets.has(chosen.market))
    markets.set(chosen.market, marketName(chosen.market));
  return { brands: list(brands, words.brand), markets: list(markets, words.market) };
}

const fits = (chosen: string | null, value: string | null | undefined) =>
  chosen === null || chosen === (value ?? NOT_SAID);

/** The tags of what is chosen, and whether some visits don't say what would put them in or out of it. */
export function tagsOf(
  tags: readonly Tagged[],
  ownerOf: (tag: string) => Owner,
  chosen: { brand: string | null; market: string | null },
) {
  const all = tags.map((t) => ({ ...t, ...ownerOf(t.tag) }));
  const seen = all.filter((t) => t.visits > 0);
  return {
    tags: all
      .filter((t) => fits(chosen.brand, t.brand?.value) && fits(chosen.market, t.market))
      .map((t) => t.tag),
    marketUnsaid:
      chosen.market !== null &&
      chosen.market !== NOT_SAID &&
      seen.some((t) => t.market === null && fits(chosen.brand, t.brand?.value)),
    brandUnsaid:
      chosen.brand !== null && chosen.brand !== NOT_SAID && seen.some((t) => t.brand === null),
  };
}
