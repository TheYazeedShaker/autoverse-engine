import type { Change } from "../figures";

// What the tab shows, once PostHog's rows are read. Pure.

export const PAGE_GROUPS = [
  "website",
  "profile",
  "pitch",
  "pricing",
  "brochures",
  "showroom",
] as const;
export type PageGroup = (typeof PAGE_GROUPS)[number];

export interface GroupLine {
  group: PageGroup;
  /** Null: nothing counts these pages. */
  figures: {
    visits: number;
    visitors: number;
    seconds: number | null;
    lastAt: string | null;
    change: Change;
  } | null;
  /** The day it was taken down. */
  offlineSince: string | null;
}

export interface PageLine {
  key: string;
  name: string;
  detail: string | null;
  href: string | null;
  visits: number;
  visitors: number;
  seconds: number | null;
  change: Change;
}

export interface Share {
  name: string;
  visits: number;
  share: number;
}

export interface OurPages {
  figures: {
    visits: number;
    visitors: number;
    visitsChange: Change;
    visitorsChange: Change;
    seconds: number | null;
    /** On how many openings the time is known, of all. */
    measured: number;
    openings: number;
    phones: Share | null;
  };
  days: { day: string; now: number | null; before: number | null }[];
  /** Only on All. */
  groups: GroupLine[];
  pages: PageLine[];
  /** Only for the pitch and the profile, and only for who reads leads. */
  opens:
    | {
        key: string;
        at: string;
        page: string;
        country: string;
        device: string;
        seconds: number | null;
        read: number | null;
      }[]
    | null;
  reach: Share[] | null;
  from: Share[];
  /** Shares of all the visits, not only of those with a campaign. */
  campaigns: Share[];
  languages: Share[];
  countries: Share[];
  devices: Share[];
  buttons: { key: string; label: string; to: string; clicks: number; change: Change }[];
  problems: { page: string; dead: number; rage: number }[];
}
