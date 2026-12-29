/** The price book's words (A20, view only). */
export const pricesCopy = {
  loading: "Loading the price book…",
  empty: "The price book is empty.",
  failures: {
    missing: "The price book isn't available here yet: the database doesn't have this page's read.",
    refused: "Your role can't read the price book.",
    not_found: "The price book couldn't be found.",
    failed: "The price book couldn't be loaded.",
  },
  viewOnly: "To change a price, use the current admin. What each plan costs is on the Plans page.",
  everyMarket: "The price book is the same in every market, so all of it is shown.",
  hidden: "Hidden: only owner and finance see these details.",
  notSet: "Not set yet",
} as const;
