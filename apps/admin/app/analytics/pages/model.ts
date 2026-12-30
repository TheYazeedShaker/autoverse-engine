import type { Change } from "../figures";

// What the tab shows. figures.ts makes it from PostHog's rows.

export const PAGE_GROUPS = [
  "website",
  "profile",
  "pitch",
  "pricing",
  "brochures",
  "showroom",
] as const;
export type PageGroup = (typeof PAGE_GROUPS)[number];
export type Chosen = PageGroup | "all";

export interface GroupLine {
  group: PageGroup;
  /** The first day counted, when the chosen period began before it. */
  since: string | null;
  /** Null: nothing has ever counted these pages, which isn't 0. */
  figures: {
    visits: number;
    visitors: number;
    seconds: number | null;
    lastAt: string | null;
    change: Change;
  } | null;
}

export interface PageLine {
  key: string;
  name: string;
  detail: string | null;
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

/** One visit to the pitch or the profile: never whose. Only for people who read leads. */
export interface LatestVisit {
  key: string;
  at: string;
  page: string;
  country: string;
  device: string;
  seconds: number | null;
  /** How far, of 100; null where the page doesn't say. */
  read: number | null;
}

export interface OurPages {
  /** The first day counted; null: never. */
  since: string | null;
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
  /** Null: these pages don't say which sections were reached. */
  reach: Share[] | null;
  from: Share[];
  /** Shares of all the visits, not only of those with a campaign. */
  campaigns: Share[];
  languages: Share[];
  countries: Share[];
  devices: Share[];
  buttons: { key: string; label: string; to: string; clicks: number; change: Change }[];
  /** Null: these pages don't record them. */
  problems: { page: string; dead: number; repeated: number }[] | null;
}
