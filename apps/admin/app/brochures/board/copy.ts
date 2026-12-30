import type { BrochurePart } from "../../../lib/brochures/parts";
import type { Filter } from "../query";

// The words of the Brochures page by what to do. What it shares with the table of before is in ../copy.ts.

export const boardCopy = {
  show: "Show",
  all: "All",
  filters: {
    work: "To finish",
    published: "Published",
    none: "Not started",
    down: "Taken down",
  } satisfies Record<Filter, string>,
  brand: "Brand",
  allBrands: "All brands",
  search: "Find a car",
  nothing: "Nothing here for these filters.",
  finish: { title: "Finish these", note: "The closest to ready first" },
  live: {
    title: "Published",
    visits: "Visits in the last 30 days",
    since: "Visits since 9 December",
    open: "Live for everyone",
  },
  down: { title: "Taken down", note: "Not online any more. What was written is kept" },
  next: {
    title: "Start next",
    byUse: "The most used cars that have no brochure",
    byName: "Cars that have no brochure",
  },
  brands: { title: "By brand" },
  parts: {
    text: "text",
    photos: "photos",
    figures: "figures",
    design: "design",
  } satisfies Record<BrochurePart, string>,
  ready: "Ready to check",
  only: (part: string, many: boolean) => `Only the ${part} ${many ? "are" : "is"} missing`,
  missing: (parts: string) => `${parts.charAt(0).toUpperCase()}${parts.slice(1)} are missing`,
  check: "Check it ↗",
  seeLive: "See live ↗",
  seeLiveOf: (car: string) => `See live, ${car}. Opens the published brochure in a new tab`,
  upToDate: "Up to date",
  visitWord: (count: number) => (count === 1 ? "visit" : "visits"),
  copyLink: "Copy link",
  copyLinkOf: (car: string) => `Copy link, ${car} brochure`,
  used: (count: number) => `${count.toLocaleString("en")} used its configurator, 30 days`,
  counts: ({ published, work, down, none }: Record<Filter, number>) =>
    [
      published > 0 && `${published} published`,
      work > 0 && `${work} in progress`,
      down > 0 && `${down} taken down`,
      none > 0 && `${none} not started`,
    ]
      .filter(Boolean)
      .join(", "),
  chip: { published: "published", work: "in progress", down: "taken down", none: "not started" },
  newVersion: "new version in progress",
} as const;
