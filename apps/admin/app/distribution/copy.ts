import { many, num } from "../../lib/live/words";
import type { SiteState } from "./query";

/** Where it's shown's words; what is changed here has its own (edit/copy.ts). */
export const whereCopy = {
  loading: "Loading the websites…",
  viewOnly: "For viewing only. Websites are allowed and blocked in the current admin.",
  /** Changed here, but not by this person, or not while the lists can't be read. */
  reading: "For viewing only.",
  change: "Allow or block ↗",
  views: { label: "Ways to look at it", websites: "By website", cars: "By car" },
  figures: {
    label: "Summary",
    websites: "Websites showing our cars",
    opens: "Opens on them",
    days: "Last 30 days",
    news: "On no list",
    check: "Check these",
    none: "Nothing to check",
    blocked: "Blocked websites",
    everyBrand: "For every brand",
    about: "About these opens",
    help: "Each car's ten busiest websites are counted each day, so a quiet website's opens can be a little low.",
  },
  check: {
    title: "Check these",
    empty: "Nothing to check.",
    news: (n: number) =>
      n === 1 ? "website on no list shows our cars" : "websites on no list show our cars",
    newsNote: "Allow or block each one.",
    unnamed: (n: number) =>
      n === 1 ? "try from a website we couldn't name" : "tries from websites we couldn't name",
    tries: (n: number, host: string) => `${n === 1 ? "try" : "tries"} from ${host}, stopped`,
    since: (day: string) => `Since ${day}.`,
    last: (day: string, car: string | null) => `Last one ${day}${car ? `, for the ${car}` : ""}.`,
  },
  websites: {
    title: "Websites showing our cars",
    search: "Search a website or brand",
    none: "No website matches.",
    empty: "No website showed these cars in the last 30 days.",
    columns: {
      website: "Website",
      brands: "Brands",
      cars: "Cars",
      opens: "Opens, 30 days",
      state: "State",
    },
    show: "State",
    all: "All states",
    brand: "Brand",
    allBrands: "All brands",
  },
  cars: {
    title: "Where each car is shown",
    search: "Search a car or website",
    none: "No car matches.",
    empty: "No car here.",
    columns: { car: "Car", websites: "Websites", opens: "Opens, 30 days" },
    nowhere: "No website in the last 30 days",
    more: (n: number) => `and ${num(n)} more`,
    one: "One car.",
    all: "Show every car",
  },
  states: {
    allowed: "Allowed",
    new: "On no list",
    blocked: "Blocked",
    ours: "Our own",
  } satisfies Record<SiteState, string>,
  unlisted: (notNamed: number, tooMany: number) =>
    [
      notNamed > 0
        ? `${many(notNamed, "open", "opens")} came directly, or from a page the browser didn't name.`
        : "",
      tooMany > 0
        ? `${many(tooMany, "open", "opens")} came from websites that aren't named one by one.`
        : "",
    ]
      .filter(Boolean)
      .join(" "),
  lists: {
    title: "Allowed, blocked and turned away",
    note: "For every brand and market together.",
    search: "Search a website",
    none: "No website matches.",
    empty: "No website is allowed, blocked or turned away yet.",
    columns: {
      website: "Website",
      state: "State",
      since: "Allowed since",
      tries: "Tries stopped",
      last: "Last try",
    },
    /** In place of "On no list", for a website that was turned away. */
    turnedAway: "Turned away",
    market: (market: string) =>
      `The allowed and blocked lists and the stopped tries are for all markets together, so they aren't shown for ${market}. Pick "All markets" in the top bar to see them.`,
  },
  notEnforced:
    "The allowed list isn't switched on, so a website on no list can still show our cars, and tries aren't recorded. Blocked websites are turned away.",
  gaps: {
    not_connected: "The website lists aren't connected yet, so no website's state is shown.",
    failed: "The website lists couldn't be read just now, so no website's state is shown.",
    opens: "The opens couldn't be loaded, so the websites showing our cars aren't here.",
  },
  failed: {
    missing:
      "This page isn't connected yet. The database needs its update for the Cars pages first.",
    refused: "Your role can't open the cars.",
    not_found: "The cars couldn't be loaded.",
    failed: "The cars couldn't be loaded.",
  },
  noneInMarket: (market: string) =>
    `No car is in ${market} yet. Pick another market in the top bar.`,
  noCars: "Today's cars haven't been brought in yet.",
};
