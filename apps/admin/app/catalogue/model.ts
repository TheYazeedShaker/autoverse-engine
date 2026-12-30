import type { StaffArea } from "../../lib/auth/roles";
import { pictureUrl } from "../../lib/car-pictures/names";
import { marketsOf } from "../../lib/cars/directory";
import { marketName } from "../../lib/shell/markets";
import { configuratorUrl, websiteCode } from "./configurator";
import { carsCopy as copy } from "./copy";
import { carsHref, NEEDS, type Need } from "./query";
import type { CarAnswer, CarLink, CarSides, ListedCar } from "./read";
import { total, type CatalogueCar, type Side } from "./groups";
import { list, pricesFrom } from "./words";

// The Catalogue's cars as its pages show them, for the market in the top bar: every list, count, price
// and link comes from here, so the market filters all of them the same way. A car's markets are its
// sides in today's configurator. Use, health and clients are known there by the old brand and car ids,
// so each side finds its own.
//
// null is "not known": the person may not read it, or it couldn't be read. It is never shown as 0.

export interface UsageRow {
  brand_id: string;
  model_id: string;
  opens: number;
  used: number;
}
export interface Health {
  /** The last seven days, a row for each car that was checked. */
  checks: readonly { brand_id: string; model_id: string; checks: number; ok: number }[];
  /** The cars whose newest check failed. */
  failing: readonly { brand_id: string; model_id: string }[];
}
export interface ClientOf {
  id: string;
  name: string;
  brandKeys: readonly string[];
}

export interface Sources {
  cars: readonly ListedCar[];
  /** null when they couldn't be read: then no car can be filtered by market. */
  links: readonly CarLink[] | null;
  /** null when they couldn't be read, or the database can't say yet. */
  sides: readonly CarSides[] | null;
  market: string | null;
  origin: string | null;
  usage: readonly UsageRow[] | null;
  health: Health | null;
  clients: readonly ClientOf[] | null;
  /** The small pictures there are; null while they are off, or can't be listed. */
  pictures: ReadonlyMap<string, string> | null;
}

export function buildCatalogue(from: Sources): CatalogueCar[] {
  const market = from.links ? from.market : null;
  const byCar = new Map<string, CarLink[]>();
  for (const l of from.links ?? [])
    if (market === null || marketsOf(l).includes(market))
      byCar.set(l.model_id, [...(byCar.get(l.model_id) ?? []), l]);

  return from.cars.flatMap((car) => {
    const mine = byCar.get(car.id) ?? [];
    if (market !== null && mine.length === 0) return [];
    const sides = mine.map((l) => sideOf(l, from, market));
    const prices = pricesFrom(car.prices_from, market);
    const keys = new Set(sides.map((s) => s.brandKey));
    const clients =
      from.clients &&
      from.clients
        .filter((c) => c.brandKeys.some((k) => keys.has(k)))
        .map(({ id, name }) => ({ id, name }));
    const has: Record<Need, boolean> = {
      price: prices.length === 0,
      unofficial: car.prices_from.some(
        (p) => !p.is_official && (market === null || p.market_code === market),
      ),
      client: clients?.length === 0,
      arabic: car.name_ar === car.name_en,
      broken: sides.some((s) => s.health === "failing"),
      // Known only after the page: pictures.ts adds it.
      unprotected: false,
    };
    return [
      {
        id: car.id,
        name: car.name_en,
        brand: car.brand_slug,
        brandName: car.brand_name,
        badge_label: car.badge_label,
        year: car.year,
        publish_state: car.publish_state,
        trims: car.trims,
        colours: car.colours,
        interiors: car.interiors,
        sides,
        // A car with no side has none either: its frame is still the others'.
        picture: from.pictures ? (sides.find((s) => s.picture)?.picture ?? null) : undefined,
        everywhere: (from.links ?? [])
          .filter((l) => l.model_id === car.id)
          .map((l) => ({
            marketName: nameOfMarket(l),
            brandKey: l.brand_key,
            modelKey: l.model_key,
          })),
        prices,
        showroom: from.sides?.find((s) => s.model_id === car.id)?.showroom?.map(marketName) ?? null,
        used: from.usage && total(sides.map((s) => s.used)),
        opens: from.usage && total(sides.map((s) => s.opens)),
        clients,
        needs: NEEDS.filter((n) => has[n]),
      },
    ];
  });
}

const nameOfMarket = (l: CarLink) => list(marketsOf(l).map(marketName)) || copy.noMarket;

function sideOf(
  link: CarLink,
  { origin, usage, health, pictures }: Sources,
  market: string | null,
): Side {
  const same = (r: { brand_id: string; model_id: string }) =>
    r.brand_id === link.brand_key && r.model_id === link.model_key;
  // No row is a car nobody opened in the period: the read has every car that was.
  const use = usage && (usage.find(same) ?? { used: 0, opens: 0 });
  const checked = health?.checks.find(same);
  return {
    key: `${link.brand_key}/${link.model_key}`,
    markets: marketsOf(link),
    shared: market !== null && marketsOf(link).length > 1,
    marketName: nameOfMarket(link),
    brandKey: link.brand_key,
    modelKey: link.model_key,
    picture: pictures ? pictureUrl(pictures, link.brand_key, link.model_key) : undefined,
    href: origin && configuratorUrl(link, origin),
    code: origin && websiteCode(link, origin),
    used: use && use.used,
    opens: use && use.opens,
    health:
      health && (health.failing.some(same) ? "failing" : checked?.checks ? "working" : "unchecked"),
    checks: checked?.checks ?? 0,
    ok: checked?.ok ?? 0,
  };
}

export interface GoLink {
  label: string;
  note: string;
  href: string;
}

/** Where else a brand (or a car of it) is, only in areas this person can open and that are built. */
export function goTo(
  cars: readonly CatalogueCar[],
  open: ReadonlySet<StaffArea>,
  about: "brand" | "car",
): GoLink[] {
  const [first] = cars;
  if (!first) return [];
  const c = copy.go;
  const clients = new Map(cars.flatMap((car) => car.clients ?? []).map((x) => [x.id, x.name]));
  const links: GoLink[] = [];
  if (open.has("clients") && first.clients) {
    for (const [id, name] of clients)
      links.push({ label: c.client, note: name, href: `/clients?client=${id}` });
    if (clients.size === 0) links.push({ label: c.clients, note: c.noneLinked, href: "/clients" });
  }
  if (open.has("analytics"))
    // One link: Analytics knows the Catalogue's own ids, and follows the market in the top bar.
    links.push({
      label: c.analytics,
      note: c.analyticsNote,
      href:
        about === "car"
          ? `/analytics?car=${encodeURIComponent(first.id)}`
          : `/analytics?brand=${encodeURIComponent(first.brand)}`,
    });
  if (open.has("leads"))
    links.push({
      label: c.leads,
      note: c.leadsNote,
      href: `/leads?brand=${encodeURIComponent(first.brand)}`,
    });
  if (open.has("brochures"))
    links.push({
      label: c.brochures,
      note: c.brochuresNote,
      href: `/brochures?brand=${encodeURIComponent(first.brand)}`,
    });
  links.push({
    label: c.links,
    note: c.linksNote,
    href: carsHref({ view: "links", brand: first.brand }),
  });
  if (open.has("distribution"))
    links.push({ label: c.where, note: c.whereNote, href: `/distribution?brand=${first.brand}` });
  if (open.has("changes"))
    links.push({ label: c.changes, note: c.changesNote, href: "/changes?area=catalogue" });
  return links;
}

/** The car with only the markets shown: a brand's markets can be more than the car's own. */
export function inItsMarkets(
  record: CarAnswer,
  car: CatalogueCar | undefined,
  market: string | null,
): CarAnswer {
  const known = car?.sides.flatMap((s) => s.markets) ?? [];
  const mine = new Set(market === null ? known : known.filter((m) => m === market));
  if (mine.size === 0) return record;
  const shown = <T extends { market_code: string }>(rows: readonly T[]) =>
    rows.filter((r) => mine.has(r.market_code));
  return {
    ...record,
    markets: shown(record.markets),
    trims: record.trims.map((t) => ({ ...t, prices: shown(t.prices) })),
    options: record.options.map((x) => ({ ...x, prices: shown(x.prices) })),
  };
}

/** What admin_catalogue_cars says of a car, from the car itself. */
export function asListed(car: CarAnswer): ListedCar {
  return {
    ...car,
    trims: car.trims.length,
    colours: car.options.filter((o) => o.kind === "exterior_color").length,
    interiors: car.options.filter((o) => o.kind === "interior_color").length,
    prices_from: car.markets.flatMap((m) =>
      [true, false].flatMap((is_official) => {
        const amounts = car.trims
          .flatMap((t) => t.prices)
          .filter((p) => p.market_code === m.market_code && p.is_official === is_official)
          .flatMap((p) => (p.amount === null ? [] : [p.amount]));
        return amounts.length > 0 ? [{ ...m, amount: Math.min(...amounts), is_official }] : [];
      }),
    ),
  };
}
