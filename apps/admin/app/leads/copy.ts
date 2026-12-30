// The Leads page's words (A9), in one place. Plain, short, one idea each.

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const leadsCopy = {
  title: "All leads",
  loading: "Loading leads…",
  failed: "Leads couldn't be loaded.",
  refused: "Your role can't read leads.",
  retry: "Try again",
  hidden: {
    worker:
      "Phone and email stay hidden until you open a new lead and press Reveal. Each time is recorded.",
    every:
      "Phone and email stay hidden until you open a lead and press Reveal. Each time is recorded.",
    reader:
      "Phone and email stay hidden here. If your role can reveal them, the button is on a new lead's own page. Each time is recorded.",
  },
  olderOpenNote:
    "Older leads came from the older configurator form, which kept no record of consent. An export says so beside each.",
  olderNote:
    "Older leads came from the older configurator form, which kept no record of consent. They are read-only and can't be exported.",
  waitingLink: (n: number) => `See the ${n} waiting for a call`,
  /** When one of the two sources isn't whole. */
  sources: {
    newMissing:
      "New leads aren't shown here yet: the database can't yet hand them over with the phone and email hidden.",
    newFailed: "New leads couldn't be loaded, so they are missing from this list and its figures.",
    olderFailed:
      "Older leads couldn't be loaded, so they are missing from this list and its figures.",
    capped:
      "There are more leads than this page reads at once, so only the newest are listed and counted. Choose earlier dates to see the others.",
    everyMarket:
      "Older leads from every market are shown: where each car is sold couldn't be read. Refresh to try again.",
  },
  kpi: {
    waiting: "Waiting for a first call",
    oldest: (days: number) =>
      days === 0 ? "The oldest came today" : `Oldest: ${plural(days, "day", "days")}`,
    nobody: "None",
    lastWeek: "New, last 7 days",
    testDrives: (n: number) => plural(n, "test drive", "test drives"),
    all: "All leads",
    inDates: "Leads in these dates",
    since: (when: string) => `Since ${when}`,
  },
  columns: {
    person: "Person",
    car: "Car",
    wants: "Wants",
    source: "Came from",
    when: "When",
    status: "Status",
  },
  filters: {
    brand: "Brand",
    car: "Car",
    type: "Wants",
    status: "Status",
    from: "From",
    to: "To",
    allBrands: "All brands",
    allCars: "All cars",
    allTypes: "All requests",
    allStatuses: "All statuses",
    chosen: "The one chosen",
    show: "Show",
    clear: "Clear",
  },
  problems: {
    dates:
      "Those dates can't be used, so the last 400 days are shown. Choose both, at most 400 days.",
    brand: "That isn't a brand, so every brand is shown.",
    car: "That isn't a car, so every car is shown.",
  },
  empty: "No leads yet.",
  noMatches: "Nothing here for this market and these filters.",
  pastEnd: "There are no more leads on this page.",
  showing: (from: number, to: number, total: number) => `Showing ${from}–${to} of ${total}`,
  pages: "Pages of leads",
  newer: "Newer",
  older: "Older",
  /** The list's own word for New: what is to be done about it. */
  waiting: "Waiting for a call",
  marketUnknown: "Market not known",
  noCar: "No car named",
  client: (name: string) => `Client: ${name}`,
  prefers: (when: string) => `Prefers ${when}`,
  hasNotes: "Has notes in the older admin",
  olderForm: "Older form",
  /** Beside the grey button: why it is grey. */
  exportOnlyOlder:
    "Nothing to export: these are all older requests, which can only be read right now.",
  exportLeftOut: "The older requests in the list aren't in it: they can only be read right now.",
  exportNone: "Nothing to export: no lead matches.",
  /** Only when the list has new leads: an older request is exported by its number. */
  exportNarrowed: "For new leads, the export can't follow a brand or a car. Clear them to export.",
  exportTooMany: (most: number) =>
    `More than ${most} leads match, and a file holds at most ${most} of each kind. Choose fewer with the filters or the dates.`,
  none: "—",
} as const;
