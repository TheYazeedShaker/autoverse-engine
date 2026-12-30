/** The Plans page's words (A20, view only). */
export const plansCopy = {
  loading: "Loading the plans…",
  empty: "There are no plans yet.",
  failures: {
    missing: "Plans aren't available here yet: the database doesn't have this page's read.",
    refused: "Your role can't read plans.",
    not_found: "The plans couldn't be found.",
    failed: "The plans couldn't be loaded.",
  },
  viewOnly: "To change a plan, use the current admin.",
  everyMarket: "Plans are the same in every market, so all of them are shown.",
  hidden: "Price hidden",
  hiddenWhy: "Prices are hidden: only owner, finance and advisor see them.",
  noPrice: "No list price",
  offSale: "Not on sale",
  onSale: "On sale",
  includes: "What each plan includes",
  feature: "Feature",
  trialNote:
    "A client on trial gets the trial's own tokens, set in the price book, not the plan's.",
  exceptionNote: "One client can have an exception to any of these.",
  seeExceptions: "See who has one",
  clients: "Clients: ",
  noClients: "No client is on it now.",
  noneHere: "No client in this market is on it.",
  elsewhere: (n: number) => `${n} more in other markets.`,
  clientsFailed: "Which clients are on each plan couldn't be loaded.",
} as const;
