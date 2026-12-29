/** The Clients page's words (A16, view only). */
export const clientsCopy = {
  loading: "Loading the clients…",
  loadingOne: "Loading this client…",
  empty: "There are no clients yet.",
  failures: {
    missing: "Clients aren't available here yet: the database doesn't have this page's reads.",
    refused: "Your role can't read clients.",
    not_found: "There is no such client.",
    failed: "The clients couldn't be loaded.",
  },
  title: "Clients and their brands",
  search: "Search clients or brands",
  noMatches: "No client or brand matches that.",
  everyMarket: "A client's contract covers every market, so all of them are shown.",
  viewOnly: "To change a client, use the current admin.",
  columns: {
    client: "Client",
    brands: "Brands",
    plan: "Plan",
    contract: "Contract",
    value: "A month",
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
