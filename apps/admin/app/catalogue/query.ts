// The Cars pages' address: `?brand=<slug>` for the list, `?car=<id>&tab=<tab>` for one car,
// `?view=import` for bringing today's cars in (owners). A value that
// isn't one of those is dropped.

export type SearchParams = Record<string, string | string[] | undefined>;

export const CAR_TABS = [
  "identity",
  "stats",
  "trims",
  "options",
  "specs",
  "media",
  "settings",
] as const;
export type CarTab = (typeof CAR_TABS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

export interface CarsQuery {
  /** The list's brand; also where "All cars" goes back to from a car. */
  brand: string | null;
  car: string | null;
  tab: CarTab;
  /** Bringing today's cars in, instead of the list. */
  importing: boolean;
}

export const IMPORT_HREF = "/catalogue?view=import";

export function parseCarsQuery(params: SearchParams): CarsQuery {
  const { brand, car, tab } = params;
  return {
    brand: typeof brand === "string" && SLUG.test(brand) ? brand : null,
    car: typeof car === "string" && UUID.test(car) ? car : null,
    tab: CAR_TABS.find((t) => t === tab) ?? "identity",
    importing: params.view === "import",
  };
}

export function carsHref({ brand, car, tab }: Partial<CarsQuery>): string {
  const params = new URLSearchParams();
  if (brand) params.set("brand", brand);
  if (car) params.set("car", car);
  if (car && tab && tab !== "identity") params.set("tab", tab);
  const query = params.toString();
  return query ? `/catalogue?${query}` : "/catalogue";
}
