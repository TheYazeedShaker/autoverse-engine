// The Brochures page's address: `?state=<filter>&brand=<slug>`. A value that isn't one of those is dropped.

export type SearchParams = Record<string, string | string[] | undefined>;

export const FILTERS = ["published", "work", "down", "none"] as const;
export type Filter = (typeof FILTERS)[number];

const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

export interface BrochuresQuery {
  state: Filter | "";
  brand: string;
}

export const brochuresHref = ({ state }: { state: Filter }) => `/brochures?state=${state}`;

/** The page with its state and brand chosen; neither is the whole page. */
export function boardHref({ state, brand }: BrochuresQuery): string {
  const params = new URLSearchParams();
  if (state) params.set("state", state);
  if (brand) params.set("brand", brand);
  const query = params.toString();
  return query ? `/brochures?${query}` : "/brochures";
}

/** One brochure, by its ids in the current admin and its country: `?brochure=<brand>.<market>.<model>`. */
export interface BrochureIds {
  brand: string;
  market: string;
  model: string;
}
const ONE = /^([a-z0-9][a-z0-9-]{0,79})[.]([A-Z]{2})[.]([a-z0-9][a-z0-9-]{0,79})$/;

const idOf = ({ brand, market, model }: BrochureIds) => `${brand}.${market}.${model}`;
export const brochureHref = (ids: BrochureIds) => `/brochures?brochure=${idOf(ids)}`;
export const draftHref = (ids: BrochureIds) => `/brochures/draft?brochure=${idOf(ids)}`;

export function parseBrochure(value: unknown): BrochureIds | null {
  const [, brand, market, model] = (typeof value === "string" && ONE.exec(value)) || [];
  return brand && market && model ? { brand, market, model } : null;
}

/** null for ids that can't be in an address. */
export function brochureHrefOf(
  brand: string | null,
  market: string | null,
  model: string | null,
): string | null {
  const ids = parseBrochure([brand, market, model].join("."));
  return ids && brochureHref(ids);
}

export const parseBrochuresQuery = ({ state, brand }: SearchParams): BrochuresQuery => ({
  state: FILTERS.find((f) => f === state) ?? "",
  brand: typeof brand === "string" && SLUG.test(brand) ? brand : "",
});
