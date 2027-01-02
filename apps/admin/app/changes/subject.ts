import type { CarMap } from "../../lib/cars/car-map";
import { catalogueLinks } from "../../lib/cars/links";
import { directoryOf } from "../../lib/cars/directory";
import type { Change } from "../../lib/overview/sections";
import type { ChangeLine } from "../../lib/overview/words";
import { marketName } from "../../lib/shell/markets";
import { carsHref } from "../catalogue/query";

// What a change was made to, by name, with its page: a car, a brand, a client or a person. The log keeps
// ids; the names come from the reads those pages use, and only what this person may open is a link. A
// thing nobody can name keeps what the log says. Pure.

export interface Subject {
  name: string;
  href: string | null;
}

export interface Names {
  map: CarMap;
  /** The Catalogue's pages can be opened. */
  linked: boolean;
  /** The clients' names by id, for a person who can open the Clients page; else null. */
  clients: ReadonlyMap<string, string> | null;
  /** The Staff page can be opened. */
  staff: boolean;
}

const PEOPLE = new Set(["auth.users", "public.profiles", "accounts.staff"]);
const isCode = (text: string) => /^[a-z0-9]+(?:[-_/][a-z0-9]+)*$/.test(text);
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function subjectsOf(c: Change, line: ChangeLine, names: Names): Subject[] {
  const { map, linked } = names;
  const sides = map.state === "ok" ? map.sides : [];
  const directory = directoryOf(sides, linked);
  const brand = (key: string): Subject => {
    const side = sides.find((s) => s.brandKey === key || s.brand?.slug === key);
    return side
      ? { name: side.brand?.name ?? side.brandName, href: directory.brandHref(side.brandKey) }
      : { name: key, href: null };
  };
  const type = c.entity_type ?? "";

  if (c.area === null) return line.where ? older(line.where, line.what, names, brand) : [];
  if (PEOPLE.has(type)) {
    // The number sign's part stays in the browser: no log of ours keeps whose row was opened.
    const href = names.staff && c.entity_id ? `/staff#${c.entity_id}` : null;
    return line.where ? [{ name: line.where, href }] : [];
  }
  if (type === "accounts.organisation_brands") {
    const [org = "", key = ""] = c.entity_id?.split(":") ?? [];
    const client = names.clients?.get(org);
    return [
      ...(client ? [{ name: client, href: `/clients?client=${encodeURIComponent(org)}` }] : []),
      ...(key ? [brand(key)] : []),
    ];
  }
  if (type === "public.configurator_cars" || type === "public.car_markets") {
    const row = { ...c.before, ...c.after };
    const car = map.state === "ok" ? map.cars.find((x) => x.id === row.model_id) : undefined;
    const market = typeof row.market_code === "string" ? marketName(row.market_code) : null;
    return car
      ? [
          {
            name: `${car.brand.name} · ${car.name}`,
            href: linked ? carsHref({ car: car.id }) : null,
          },
          ...(market ? [{ name: market, href: null }] : []),
        ]
      : [];
  }
  if (type === "public.trim_prices") {
    // Its row knows the trim by its id only; the car's own page has the whole history.
    const market = { ...c.before, ...c.after }.market_code;
    return typeof market === "string" ? [{ name: marketName(market), href: null }] : [];
  }
  return line.where ? [{ name: line.where, href: catalogueLinks(map, linked).ofChange(c) }] : [];
}

/** An older row's target can be a brand's or a car's code, which its sentence has often said already. */
function older(
  target: string,
  sentence: string,
  { map, linked }: Names,
  brand: (key: string) => Subject,
): Subject[] {
  if (!isCode(target)) return [{ name: target, href: null }];
  const sides = map.state === "ok" ? map.sides : [];
  const [brandKey, modelKey] = target.split("/");
  const car = modelKey && sides.find((s) => s.brandKey === brandKey && s.modelKey === modelKey);
  if (car)
    return [
      {
        name: `${car.brand?.name ?? car.brandName} · ${car.modelName}`,
        href: linked ? carsHref({ car: car.id }) : null,
      },
    ];
  const known = brand(target);
  if (known.name !== target) return [known];
  return plain(sentence).includes(plain(target)) ? [] : [known];
}
