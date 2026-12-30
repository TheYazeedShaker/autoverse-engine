// The Catalogue's address: the cars (`?need=<filter>&q=<search>`), `?view=brands`, `?view=deleted`, `?view=links&brand=…`,
// `?brand=<slug>` for one brand, `?car=<id>&tab=<tab>&side=<market>` for one car, with `&edit=1` to change it. A value that isn't one of those is
// dropped.

export type SearchParams = Record<string, string | string[] | undefined>;

/** "deleted" only while admin_recycle_bin is on (bin/on-page.tsx). */
export const VIEWS = ["cars", "brands", "links", "deleted"] as const;
export type View = (typeof VIEWS)[number];

export const CAR_TABS = ["overview", "setup", "interactions"] as const;
/** Everything else recorded about a car, reached from its overview. */
export const CAR_PARTS = ["identity", "stats", "trims", "options", "specs", "media"] as const;
export type CarPart = (typeof CAR_PARTS)[number];
export type CarTab = (typeof CAR_TABS)[number] | CarPart;

/** What a car can still be missing, as far as today's reads can say. */
export const NEEDS = ["price", "unofficial", "client", "arabic", "broken", "unprotected"] as const;
export type Need = (typeof NEEDS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const MARKET = /^[A-Z]{2}$/;
const MAX_SEARCH = 60;

export interface CarsQuery {
  view: View;
  brand: string | null;
  car: string | null;
  tab: CarTab;
  /** Which market's configurator the Setup and Interactions tabs show. */
  side: string | null;
  /** The Setup or the Interactions tab as a form (edit/). */
  edit: boolean;
  need: Need | null;
  q: string;
}

export function parseCarsQuery(params: SearchParams): CarsQuery {
  const { view, brand, car, tab, side, edit, need, q } = params;
  return {
    view: VIEWS.find((v) => v === view) ?? "cars",
    brand: typeof brand === "string" && SLUG.test(brand) ? brand : null,
    car: typeof car === "string" && UUID.test(car) ? car : null,
    tab: [...CAR_TABS, ...CAR_PARTS].find((t) => t === tab) ?? "overview",
    side: typeof side === "string" && MARKET.test(side) ? side : null,
    edit: edit === "1" && (tab === "setup" || tab === "interactions"),
    need: NEEDS.find((n) => n === need) ?? null,
    q: typeof q === "string" ? q.slice(0, MAX_SEARCH) : "",
  };
}

export function carsHref({
  view,
  brand,
  car,
  tab,
  side,
  edit,
  need,
  q,
}: Partial<CarsQuery>): string {
  const params = new URLSearchParams();
  if (car) {
    params.set("car", car);
    if (tab && tab !== "overview") params.set("tab", tab);
    if (side) params.set("side", side);
    if (edit) params.set("edit", "1");
  } else {
    if (view && view !== "cars") params.set("view", view);
    if (brand) params.set("brand", brand);
    if (need) params.set("need", need);
    if (q) params.set("q", q);
  }
  const query = params.toString();
  return query ? `/catalogue?${query}` : "/catalogue";
}
