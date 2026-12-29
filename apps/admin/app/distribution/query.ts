// Where it's shown's address: `?view=cars`, `?show=<state>`, `?brand=<slug>`, `?car=<id>`. A value that
// isn't one of those is dropped. A car opens the cars.

export type SearchParams = Record<string, string | string[] | undefined>;

export const VIEWS = ["websites", "cars"] as const;
export type View = (typeof VIEWS)[number];

/** What today's server does with a website: `new` is one that is on no list. */
export const STATES = ["allowed", "new", "blocked", "ours"] as const;
export type SiteState = (typeof STATES)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

export interface WhereQuery {
  view: View;
  show: SiteState | null;
  brand: string | null;
  car: string | null;
}

export function parseWhereQuery({ view, show, brand, car }: SearchParams): WhereQuery {
  const one = typeof car === "string" && UUID.test(car) ? car : null;
  return {
    view: one ? "cars" : (VIEWS.find((v) => v === view) ?? "websites"),
    show: STATES.find((s) => s === show) ?? null,
    brand: typeof brand === "string" && SLUG.test(brand) ? brand : null,
    car: one,
  };
}

export function whereHref({ view, show, brand, car }: Partial<WhereQuery>): string {
  const params = new URLSearchParams();
  if (view && view !== "websites" && !car) params.set("view", view);
  if (show) params.set("show", show);
  if (brand) params.set("brand", brand);
  if (car) params.set("car", car);
  const query = params.toString();
  return query ? `/distribution?${query}` : "/distribution";
}
