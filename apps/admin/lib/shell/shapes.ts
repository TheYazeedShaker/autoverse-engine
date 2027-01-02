import type { SkeletonPart } from "@autoverse/ui";
import type { ShellEntry } from "../areas";

type Id = ShellEntry["id"];

// What each area's page is made of, from the top, for the time it loads (components/shell/area-skeleton.tsx).

export const SHAPES: Record<Id, readonly SkeletonPart[]> = {
  overview: ["line", "panel", "figures", "panels"],
  links: ["bar", "table", "table"],
  catalogue: ["bar", "figures", "cards"],
  brochures: ["bar", "table"],
  distribution: ["bar", "figures", "table"],
  protection: ["bar", "figures", "cards"],
  leads: ["figures", "bar", "table"],
  analytics: ["bar", "figures", "panels"],
  clients: ["figures", "table"],
  plans: ["line", "panels", "table"],
  prices: ["line", "panels", "table"],
  finance: ["panel", "figures", "panels", "table"],
  changes: ["bar", "table"],
  system: ["line", "panel", "figures", "table"],
  staff: ["table", "table"],
  access: ["table"],
  profile: ["panels"],
};

/** One car, client or lead: its tabs, then what is known about it. */
export const RECORD: readonly SkeletonPart[] = ["line", "bar", "panel", "panels"];

/** The address's own words for one record, by page. */
const RECORDS: Partial<Record<Id, string>> = {
  catalogue: "car",
  brochures: "brochure",
  clients: "client",
  leads: "lead",
  finance: "invoice",
};

/** The shape of the page an address opens. */
export function shapeOf(
  area: Id,
  params: { has: (name: string) => boolean },
): readonly SkeletonPart[] {
  const record = RECORDS[area];
  return record && params.has(record) ? RECORD : SHAPES[area];
}
