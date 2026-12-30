import { AREA_LABELS, type StaffArea } from "../auth/roles";
import type { Todo } from "./todo";

/** The Overview's words (A6). */
export const overviewCopy = {
  loading: "Loading your list and the figures…",
  loadedAt: (when: string) => `${when}, Cairo time`,
  refresh: "Refresh",
  hello: (n: number) =>
    n === 0
      ? "Nothing needs you today"
      : `${n} ${n === 1 ? "thing needs" : "things need"} you today`,
  helloAs: (role: string, n: number) =>
    n === 0
      ? `Nothing needs ${role} today`
      : `${n} ${n === 1 ? "thing" : "things"} for ${role} today`,
  as: {
    label: "See this page as",
    show: "Show",
    note: "This changes the list only. What each role may open stays as it is.",
  },
  soldIn: (market: string) => `Only what is in ${market}, and what has no known market.`,
  everyMarket: {
    role: "Cars and clients of every market are counted: where each car is sold isn't shown to your role yet.",
    failed:
      "Cars and clients of every market are counted: where each car is sold couldn't be read. Refresh to try again.",
  },
  list: {
    title: "Your list",
    titleAs: (role: string) => `The list for ${role}`,
    note: "Different for each role",
    none: "There is no list for this role yet.",
    clear: "Everything on it is done.",
    failed: (areas: readonly StaffArea[]) =>
      `Couldn't be read, so not on the list: ${areas.map((a) => AREA_LABELS[a]).join(", ")}. Refresh to try again.`,
  },
  todo: {
    tokens: ["Client's tokens run out within 14 days", "Clients' tokens run out within 14 days"],
    unfinished: ["Request in N-Gen didn't finish", "Requests in N-Gen didn't finish"],
    waiting: ["Lead waiting for a first call", "Leads waiting for a first call"],
    broken: ["Configurator not working", "Configurators not working"],
    brochures: ["Brochure to finish", "Brochures to finish"],
    invoices: ["Invoice in draft or late", "Invoices in draft or late"],
    over: ["Client past its plan", "Clients past their plan"],
    openTrial: ["Trial with no end date", "Trials with no end date"],
    ending: ["Contract or trial ending soon", "Contracts and trials ending soon"],
    client: ["Car with no client", "Cars with no client"],
    price: ["Car without a price", "Cars without a price"],
    arabic: ["Car with no Arabic name", "Cars with no Arabic name"],
    pictures: ["Car with unprotected pictures", "Cars with unprotected pictures"],
    websites: ["Website to check", "Websites to check"],
    unofficial: ["Car with prices to confirm", "Cars with prices to confirm"],
    noBrochure: ["Car with no brochure", "Cars with no brochure"],
    unused: ["Client not using N-Gen", "Clients not using N-Gen"],
  } satisfies Record<Todo, [one: string, many: string]>,
  detail: {
    since: (what: string, when: string) => `${what}, since ${when}`,
    longest: (what: string, when: string) => `The longest: ${what}, since ${when}`,
    invoices: (drafts: number, late: number) =>
      `${[drafts > 0 && `${drafts} in draft`, late > 0 && `${late} late`].filter(Boolean).join(", ")}, in every market`,
    over: (name: string, how: string) => `${name}: ${how}`,
    openTrial: (name: string) => `${name}, until you end it`,
    first: (name: string, note: string) => `First: ${name}. ${note}`,
    websites: (names: string) => `On no list, and shows our cars: ${names}`,
    tokens: (name: string, until: string) => `First: ${name}. ${until}`,
    unfinished: (share: string, asked: number, why: string | null) =>
      `${share} of ${asked} in the last 7 days${why ? `. Most often: ${why}` : ""}`,
    unofficial: "Found online, not official",
    client: "Link the brand to the company that sells it",
    price: (withPrice: number) => `${withPrice} have a price`,
    and: (names: readonly string[], more: number) =>
      more > 0 ? `${names.join(", ")} and ${more} more` : names.join(", "),
  },
  kpi: {
    label: "Summary",
    used: "People who used a configurator",
    usedNote: "Last 30 days",
    working: "Configurators working",
    of: (n: number, all: number) => `${n} of ${all}`,
    now: "Now",
    unchecked: (n: number) => `${n} not checked yet`,
    leads: "New leads",
    alerts: "Alerts",
    unread: "Unread",
    quiet: "Nothing is down",
  },
  noneForRole: "Your role has no figures on this page.",
  missing: "—",
  failed: "Couldn't be loaded",
  live: {
    title: "Right now",
    all: "Today in Analytics",
    loading: "Loading the last 24 hours…",
    failed: "The last 24 hours couldn't be loaded. Refresh to try again.",
    hour: "Opened, last hour",
    day: "Opened, last 24 hours",
    chart: "Configurators opened in each of the last 24 hours, Cairo time",
    now: "now",
    top: "Opened most, last 24 hours",
    table: "Show as a table",
    from: "From",
    opened: "Opened",
    soFar: "so far",
    newest: (at: string) => `The last visitor on any configurator: ${at}, Cairo time.`,
    quiet: "No visitor on any configurator in the last 24 hours. If that isn't usual, check them.",
  },
  top: {
    title: "Most used cars, 30 days",
    all: "Analytics",
    empty: "Nobody used a configurator in these days.",
  },
  loadingSections: "Loading alerts and changes…",
  alerts: {
    title: "Alerts",
    unread: (n: string) => `${n} unread`,
    notRead: "unread",
    level: { bad: "Urgent", warning: "Warning", info: "For information" },
    empty: "No alerts.",
    failed: "Alerts couldn't be loaded. Refresh to try again.",
  },
  changes: {
    title: "What changed",
    all: "All changes",
    empty: "No changes you can see yet.",
    failed: "The latest changes couldn't be loaded. Refresh to try again.",
  },
} as const;
