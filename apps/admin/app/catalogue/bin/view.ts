import type { BinRow } from "./contract";
import { binCopy } from "./copy";

// The deleted rows as the list's lines. Pure.

const copy = binCopy.list;
const DAY = { timeZone: "Africa/Cairo", day: "numeric", month: "short", year: "numeric" } as const;
const day = new Intl.DateTimeFormat("en-GB", DAY);
const moment = new Intl.DateTimeFormat("en-GB", { ...DAY, hour: "2-digit", minute: "2-digit" });

export interface BinLine {
  id: string;
  entity: "brand" | "model";
  name: string;
  /** Its short name in addresses: two cars can share a name. */
  slug: string;
  about: string;
  /** Why it can't be restored yet; null when it can. */
  waits: string | null;
}

export const binLines = (
  entity: BinLine["entity"],
  rows: readonly BinRow[],
  /** The deleted brands, for whoever may see them. */
  brands: readonly BinRow[] = [],
): BinLine[] =>
  rows.map((r) => {
    const brand = entity === "model" ? brands.find((b) => b.id === r.brand_id) : undefined;
    return {
      id: r.id,
      entity,
      name: r.label,
      slug: r.slug,
      about: [
        copy.deleted(moment.format(new Date(r.deleted_at))),
        r.archived_at
          ? copy.archived
          : r.purge_after && copy.until(day.format(new Date(r.purge_after))),
      ]
        .filter(Boolean)
        .join(" · "),
      waits: brand ? copy.brandToo(brand.label) : null,
    };
  });
