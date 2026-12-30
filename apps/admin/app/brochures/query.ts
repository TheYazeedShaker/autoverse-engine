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

export const parseBrochuresQuery = ({ state, brand }: SearchParams): BrochuresQuery => ({
  state: FILTERS.find((f) => f === state) ?? "",
  brand: typeof brand === "string" && SLUG.test(brand) ? brand : "",
});
