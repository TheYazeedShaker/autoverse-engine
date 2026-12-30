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

export const parseBrochuresQuery = ({ state, brand }: SearchParams): BrochuresQuery => ({
  state: FILTERS.find((f) => f === state) ?? "",
  brand: typeof brand === "string" && SLUG.test(brand) ? brand : "",
});
