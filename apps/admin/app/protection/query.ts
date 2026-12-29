// Protection's address: `?view=cars`, `?show=<yes|no>`, `?brand=<slug>`. A value that isn't one of those is
// dropped.

export type SearchParams = Record<string, string | string[] | undefined>;

export const VIEWS = ["brands", "cars"] as const;
export type View = (typeof VIEWS)[number];
export const SHOWS = ["no", "yes"] as const;
export type Show = (typeof SHOWS)[number];

const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

export interface ProtectionQuery {
  view: View;
  show: Show | null;
  brand: string | null;
}

export function parseProtectionQuery({ view, show, brand }: SearchParams): ProtectionQuery {
  return {
    view: VIEWS.find((v) => v === view) ?? "brands",
    show: SHOWS.find((s) => s === show) ?? null,
    brand: typeof brand === "string" && SLUG.test(brand) ? brand : null,
  };
}

export function protectionHref({ view, show, brand }: Partial<ProtectionQuery>): string {
  const params = new URLSearchParams();
  if (view && view !== "brands") params.set("view", view);
  if (show) params.set("show", show);
  if (brand) params.set("brand", brand);
  const query = params.toString();
  return query ? `/protection?${query}` : "/protection";
}
