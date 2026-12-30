import type { SearchParams } from "../query";

// What the N-Gen tab shows, from the address: `?tab=ngen&days=7|30|90&client=<organisation id>`. Ids and
// whole days only. N-Gen's figures count back from today, so there are no other dates to choose.

export const NGEN_DAYS = [7, 30, 90] as const;
export type NgenDays = (typeof NGEN_DAYS)[number];
export interface NgenQuery {
  days: NgenDays;
  client: string | null;
}

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const parseNgenQuery = ({ days, client }: SearchParams): NgenQuery => ({
  days: NGEN_DAYS.find((d) => String(d) === days) ?? 30,
  client: typeof client === "string" && UUID.test(client) ? client.toLowerCase() : null,
});

export function ngenHref({ days = 30, client }: Partial<NgenQuery>): string {
  const params = new URLSearchParams({ tab: "ngen" });
  if (days !== 30) params.set("days", String(days));
  if (client) params.set("client", client);
  return `/analytics?${params}`;
}
