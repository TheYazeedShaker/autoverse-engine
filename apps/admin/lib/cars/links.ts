import { carsHref } from "../../app/catalogue/query";
import type { Change } from "../overview/sections";
import type { CarMap } from "./car-map";
import { directoryOf } from "./directory";

// The Overview's lists carry brands and cars as words: a change's own ids, or the start of an alert's
// title. This finds each one's Catalogue page, and gives nothing when it isn't certain. Pure.

export interface CatalogueLinks {
  /** The page of the brand or car a change was made to. */
  ofChange: (change: Change) => string | null;
  /** A title that begins with a car's or a brand's name, cut in two; null when it doesn't. */
  inTitle: (title: string) => { name: string; rest: string; href: string } | null;
}

export const NO_LINKS: CatalogueLinks = { ofChange: () => null, inTitle: () => null };

export function catalogueLinks(map: CarMap, linked: boolean): CatalogueLinks {
  if (map.state !== "ok" || !linked) return NO_LINKS;
  const directory = directoryOf(map.sides, linked);
  const ids = new Set(map.cars.map((c) => c.id));
  const slugs = new Map<string, Set<string>>();
  for (const { brand } of map.cars)
    slugs.set(brand.name, (slugs.get(brand.name) ?? new Set()).add(brand.slug));
  const brandPage = (name: string | null) => {
    const [slug, ...more] = [...(slugs.get(name ?? "") ?? [])];
    return slug && more.length === 0 ? carsHref({ brand: slug }) : null;
  };
  const carPage = (id: unknown) =>
    typeof id === "string" && ids.has(id) ? carsHref({ car: id }) : null;

  // The longest name first, so "Model 8 Plus" isn't read as "Model 8".
  const names = map.sides
    .flatMap((s) => [
      {
        name: `${s.brandName} ${s.modelName}`,
        href: directory.carHref(s.brandKey, s.modelKey),
      },
      { name: s.brandName, href: directory.brandHref(s.brandKey) },
    ])
    .sort((a, b) => b.name.length - a.name.length);

  return {
    ofChange: (c) => {
      switch (c.entity_type) {
        case "public.models":
          return carPage(c.entity_id);
        case "public.option_assignments":
        case "public.configurator_configs":
          return carPage(c.after?.model_id ?? c.before?.model_id);
        case "public.brands":
          return brandPage(c.entity_label);
        case "accounts.organisation_brands":
          return directory.brandHref(c.entity_id?.split(":")[1] ?? "");
        default:
          return null;
      }
    },
    inTitle: (title) => {
      const hit = names.find(({ name }) => title === name || title.startsWith(`${name} `));
      return hit?.href
        ? { name: hit.name, rest: title.slice(hit.name.length), href: hit.href }
        : null;
    },
  };
}
