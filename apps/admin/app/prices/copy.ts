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
  usedFor: (what: string) => `Used for: ${what}.`,
  now: "Now: ",
  exceptions: {
    title: "Clients with an exception",
    loading: "Loading the clients' exceptions…",
    none: "No client has an exception: each gets what its plan says.",
    search: "Search a client",
    noMatches: "No client matches that search.",
    columns: { client: "Client", what: "For", gets: "Gets", until: "Until", why: "Why" },
    instead: (value: string) => `The plan says ${value}`,
    ownPrice: (plan: string) => `Price of ${plan}`,
    contract: "The contract's end",
    contractNote: (note: string) => `The contract's note: ${note}`,
    noEnd: "No end date",
    noReason: "No reason written",
    failed: "The clients' exceptions couldn't be loaded.",
    unread: (n: number) =>
      `${n} ${n === 1 ? "client wasn't" : "clients weren't"} read, so an exception of theirs isn't here.`,
    elsewhere: (n: number) =>
      `${n} ${n === 1 ? "client is" : "clients are"} in other markets. Pick All markets to see everyone.`,
    noPlans: "The plans couldn't be loaded, so what each plan says isn't here.",
  },
} as const;
