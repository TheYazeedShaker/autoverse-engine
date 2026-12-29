import type { ProtectedCar } from "../../lib/live/read";

type Reason = NonNullable<ProtectedCar["reason"]>;

/** Protection's words (view only). */
export const protectionCopy = {
  loading: "Loading the pictures…",
  viewOnly:
    "For viewing only. Pictures are protected in the current admin. Keys are never shown here.",
  change: "Protect a car ↗",
  views: { label: "Ways to look at it", brands: "By brand", cars: "By car" },
  figures: {
    label: "Summary",
    done: "Protected",
    of: (n: number, all: number) => `${n} of ${all}`,
    configurators: "Configurators",
    left: "Not protected",
    next: "Do these next",
    none: "All protected",
    attention: "Need another try",
    attentionNote: "The last run didn't finish",
  },
  columns: {
    brand: "Brand",
    market: "Market",
    done: "Protected",
    state: "State",
    since: "Since",
    car: "Car",
    version: "Key version",
    made: "Key made",
    pictures: "Pictures protected",
  },
  states: {
    protected: "Protected",
    not: "Not protected",
    unknown: "Not known",
    part: "Partly protected",
  },
  reasons: {
    off: "Not switched on",
    waiting: "Waiting its turn",
    being_made: "Being protected now",
    not_made: "Switched on, not started",
    unfinished: "Not finished",
    failed: "The last try failed",
    server_not_set_up: "The server isn't set up for it",
  } satisfies Record<Reason, string>,
  gone: "Not in today's configurator",
  retry: "Some pictures need another try",
  brands: {
    title: "Pictures by brand",
    allCars: "All cars",
    search: "Search a brand or car",
    none: "No brand matches.",
  },
  cars: {
    title: "Pictures by car",
    search: "Search a car or brand",
    none: "No car matches.",
  },
  show: { label: "Show", all: "All", no: "Not protected", yes: "Protected" },
  brand: { label: "Brand", all: "All brands" },
  noKeyDates: "When each key was made couldn't be read just now.",
  live: {
    not_connected:
      "This page isn't connected to today's configurator yet, so it can't say which pictures are protected.",
    failed: "Which pictures are protected couldn't be read just now.",
    not_known: "Today's configurator has just started and hasn't read this yet.",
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
