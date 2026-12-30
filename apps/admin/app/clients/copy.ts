/** The Clients page's words (A16, view only). */
export const clientsCopy = {
  loading: "Loading the clients…",
  loadingOne: "Loading this client…",
  empty: "There are no clients yet.",
  only: {
    "open-trial": "Only trials with no end date.",
    ending: "Only contracts and trials that end or renew within 60 days.",
  },
  showAll: "Show every client",
  noneOfThem: "No client is in this list now.",
  failures: {
    missing: "Clients aren't available here yet: the database doesn't have this page's reads.",
    refused: "Your role can't read clients.",
    not_found: "There is no such client.",
    failed: "The clients couldn't be loaded.",
  },
  title: "Clients",
  search: "Search clients or brands",
  noMatches: "No client or brand matches that.",
  /** The top bar has a market, and whose clients can't be told apart by it. */
  everyMarket: {
    hidden: "Your role can't read which market a brand is in, so every client is shown.",
    failed: "The brands' markets couldn't be loaded, so every client is shown.",
  },
  inMarket: (market: string, left: number) =>
    `Clients in ${market}${left > 0 ? `. ${left} in other markets ${left === 1 ? "isn't" : "aren't"} shown` : ""}.`,
  noneInMarket: (market: string) => `No client has a brand in ${market}.`,
  unknownMarket: "Market not known",
  soon: (n: number) =>
    n === 0
      ? "No contract ends or renews in the next 60 days."
      : `${n} ${n === 1 ? "contract ends or renews" : "contracts end or renew"} within 60 days, or already should have. ${n === 1 ? "It is" : "They are"} first.`,
  kpi: {
    label: "Summary",
    clients: "Clients",
    clientsNote: "Companies we work with",
    trial: "On trial",
    trialNote: "Decide what comes next",
    unlinked: "Brands with no client",
    unlinkedNote: "Counted for each market",
    users: "Users",
    usersNote: "People who can sign in",
  },
  unlinked: {
    title: "Brands with no client",
    none: "Every brand here has a client.",
    link: "Link a client ↗",
  },
  add: "Add a client ↗",
  cars: (n: number) => `${n} ${n === 1 ? "car" : "cars"}`,
  go: {
    title: "Go to",
    cars: "Cars",
    analytics: "Analytics",
    leads: "Leads",
    websites: "Websites",
    changes: "Changes",
    changesNote: "to every client",
    nowhere: "No other page is open to your role.",
  },
  viewOnly: "To change a client, use the current admin.",
  columns: {
    client: "Client",
    brands: "Brands and cars",
    plan: "Plan",
    contract: "Contract",
    users: "Users",
    used: "Used it, 30 days",
    brand: "Brand",
    market: "Market",
    cars: "Cars",
  },
  ours: "Our own company",
  noBrands: "No brands",
  noPlan: "No plan",
  none: "—",
  hidden: "Hidden",
  hiddenWhy: "Amounts are hidden: only owner, finance and advisor see them.",
  back: "← Clients",
  tabs: {
    label: "Client sections",
    profile: "Profile & Markets",
    plan: "Plan & Billing",
    studio: "AI Studio",
  },
  noneOrHidden: "None shown. Notes that mention money are hidden from your role.",
} as const;

export const STATUS = {
  trial: { label: "On trial", tone: "info" },
  active: { label: "Running", tone: "success" },
  past_due: { label: "Late paying", tone: "warning" },
  paused: { label: "Paused", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  ended: { label: "Ended", tone: "neutral" },
} as const;

/** How we stand with the client, apart from its contract. */
export const RELATIONSHIP = {
  active: "A client",
  trial: "Trying it",
  paused: "On hold",
  ended: "Gone",
} as const;

export const ITEM_KIND = {
  configurator: "Configurator",
  addon: "Add-on",
  production: "Production",
} as const;
